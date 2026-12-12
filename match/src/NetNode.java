import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;

/**
 * One validator process. Four of these talk over TCP.
 * A proposal is voted by its hash. The book changes only after that block
 * has two certified children. Execution order inside the block is the book's
 * order: cancels, then amends, then new orders.
 */
public final class NetNode {
    static final int VALIDATORS = 4;
    static final int QUORUM = 3;
    private static final long FNV = 0x100000001B3L;
    private static final long FNV_OFF = 0xcbf29ce484222325L;
    private static final int HELLO = 1;
    private static final int PROPOSE = 2;
    private static final int VOTE = 3;

    private final int self;
    private final int basePort;
    private final int dataViews;
    private final int totalViews;
    private final Book book = new Book();
    private final BookGate gate = new BookGate();
    private long chainHash;
    private int blockNumber;
    private final List<Link> links = new ArrayList<>();
    private final boolean[] seen = new boolean[VALIDATORS];
    private final Proposal[] proposals;
    private final boolean[] certified;
    private final long[] certHash;
    private final boolean[] executed;
    private final int[] voteMask;
    private final int[] pendingView = new int[64];
    private final long[] pendingHash = new long[64];
    private final int[] pendingWho = new int[64];
    private int pendingVotes;
    private boolean opened;
    private boolean finished;
    private final CountDownLatch done = new CountDownLatch(1);

    public static void main(String[] args) throws Exception {
        int id = arg(args, "--id", 0);
        int base = arg(args, "--base", 19100);
        int dataViews = arg(args, "--data-views", 8);
        NetNode node = new NetNode(id, base, dataViews);
        node.start();
        node.done.await();
        Thread.sleep(1000);
        System.exit(0);
    }

    private NetNode(int self, int basePort, int dataViews) {
        this.self = self;
        this.basePort = basePort;
        this.dataViews = dataViews;
        this.totalViews = dataViews + 2;
        this.proposals = new Proposal[totalViews];
        this.certified = new boolean[totalViews];
        this.certHash = new long[totalViews];
        this.executed = new boolean[totalViews];
        this.voteMask = new int[totalViews];
    }

    private void start() throws IOException {
        ServerSocket server = new ServerSocket();
        server.setReuseAddress(true);
        server.bind(new InetSocketAddress("127.0.0.1", basePort + self));
        System.out.println("LISTEN id=" + self + " port=" + (basePort + self));
        System.out.flush();
        Thread accept = new Thread(() -> acceptLoop(server), "accept-" + self);
        accept.setDaemon(true);
        accept.start();
        for (int other = 0; other < self; other++) {
            int peer = other;
            Thread dial = new Thread(() -> dial(peer), "dial-" + self + "-" + peer);
            dial.setDaemon(true);
            dial.start();
        }
    }

    private void acceptLoop(ServerSocket server) {
        while (!finished) {
            try {
                Socket socket = server.accept();
                adopt(socket);
            } catch (IOException e) {
                if (!finished) {
                    fail(e);
                }
                return;
            }
        }
    }

    private void dial(int peer) {
        long deadline = System.nanoTime() + 20_000_000_000L;
        while (System.nanoTime() < deadline && !finished) {
            try {
                Socket socket = new Socket();
                socket.connect(new InetSocketAddress("127.0.0.1", basePort + peer), 500);
                adopt(socket);
                return;
            } catch (IOException ignored) {
                try {
                    Thread.sleep(100);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
        fail(new IOException("cannot reach peer " + peer));
    }

    private void adopt(Socket socket) throws IOException {
        socket.setTcpNoDelay(true);
        Link link = new Link(socket);
        synchronized (this) {
            links.add(link);
        }
        link.send(hello(self));
        Thread reader = new Thread(() -> readLoop(link), "read-" + self);
        reader.setDaemon(true);
        reader.start();
    }

    private void readLoop(Link link) {
        try {
            DataInputStream in = link.in;
            while (!finished) {
                int length = in.readInt();
                if (length < 1 || length > 1_000_000) {
                    throw new IOException("bad frame " + length);
                }
                byte[] body = new byte[length];
                in.readFully(body);
                onFrame(body);
            }
        } catch (EOFException ignored) {
            // A peer can exit after printing its hash.
        } catch (IOException e) {
            if (!finished) {
                fail(e);
            }
        }
    }

    private void onFrame(byte[] body) {
        try {
            DataInputStream in = new DataInputStream(new ByteArrayInputStream(body));
            int type = in.readUnsignedByte();
            if (type == HELLO) {
                onHello(in.readInt());
            } else if (type == PROPOSE) {
                onPropose(in);
            } else if (type == VOTE) {
                onVote(in.readInt(), in.readLong(), in.readInt());
            }
        } catch (IOException e) {
            fail(e);
        }
    }

    private synchronized void onHello(int id) {
        if (id < 0 || id >= VALIDATORS || id == self) {
            return;
        }
        seen[id] = true;
        for (int i = 0; i < VALIDATORS; i++) {
            if (i != self && !seen[i]) {
                return;
            }
        }
        resend();
        if (!opened && self == 0) {
            opened = true;
            propose(0);
        }
    }

    private void resend() {
        for (int view = 0; view < totalViews; view++) {
            Proposal proposal = proposals[view];
            if (proposal == null) {
                continue;
            }
            broadcast(proposeMessage(proposal));
            if (proposal.accepted) {
                broadcast(voteMessage(view, proposal.hash, self));
            }
        }
    }

    private synchronized void propose(int view) {
        if (view < 0 || view >= totalViews || proposals[view] != null) {
            return;
        }
        Batch batch = batchFor(view, dataViews);
        long parent = view == 0 ? 0L : certHash[view - 1];
        long hash = hashBatch(parent, view, batch);
        Proposal proposal = new Proposal(view, parent, hash, batch);
        proposals[view] = proposal;
        broadcast(proposeMessage(proposal));
        accept(view);
    }

    private synchronized void onPropose(DataInputStream in) throws IOException {
        int view = in.readInt();
        long parent = in.readLong();
        long hash = in.readLong();
        int count = in.readInt();
        if (view < 0 || view >= totalViews || count < 0 || count > 10_000) {
            return;
        }
        Batch batch = new Batch(count);
        for (int i = 0; i < count; i++) {
            batch.op[i] = (byte) in.readUnsignedByte();
            batch.side[i] = (byte) in.readUnsignedByte();
            batch.tick[i] = in.readInt();
            batch.qty[i] = in.readLong();
            batch.id[i] = in.readLong();
        }
        if (hashBatch(parent, view, batch) != hash) {
            return;
        }
        if (proposals[view] == null) {
            proposals[view] = new Proposal(view, parent, hash, batch);
        }
        accept(view);
    }

    private void accept(int view) {
        Proposal proposal = proposals[view];
        if (proposal == null || proposal.accepted) {
            return;
        }
        if (view > 0 && !certified[view - 1]) {
            return;
        }
        if (view > 0 && proposal.parent != certHash[view - 1]) {
            return;
        }
        proposal.accepted = true;
        addVote(view, proposal.hash, self);
        broadcast(voteMessage(view, proposal.hash, self));
        for (int i = 0; i < pendingVotes; i++) {
            if (pendingView[i] == view && pendingHash[i] == proposal.hash) {
                addVote(view, proposal.hash, pendingWho[i]);
            }
        }
    }

    private synchronized void onVote(int view, long hash, int voter) {
        if (voter < 0 || voter >= VALIDATORS || view < 0 || view >= totalViews) {
            return;
        }
        Proposal proposal = proposals[view];
        if (proposal == null || !proposal.accepted || proposal.hash != hash) {
            if (pendingVotes < pendingView.length) {
                pendingView[pendingVotes] = view;
                pendingHash[pendingVotes] = hash;
                pendingWho[pendingVotes] = voter;
                pendingVotes++;
            }
            return;
        }
        addVote(view, hash, voter);
    }

    private void addVote(int view, long hash, int voter) {
        Proposal proposal = proposals[view];
        if (proposal == null || proposal.hash != hash || proposal.certified) {
            return;
        }
        voteMask[view] |= 1 << voter;
        if (Integer.bitCount(voteMask[view]) >= QUORUM) {
            certify(view);
        }
    }

    private void certify(int view) {
        if (certified[view]) {
            return;
        }
        certified[view] = true;
        proposals[view].certified = true;
        certHash[view] = proposals[view].hash;
        System.out.println("CERT id=" + self + " view=" + view);
        System.out.flush();
        if (view + 1 < totalViews) {
            accept(view + 1);
        }
        if (view >= 2) {
            execute(view - 2);
        }
        int next = view + 1;
        if (next < totalViews && next % VALIDATORS == self) {
            propose(next);
        }
        if (view == totalViews - 1) {
            finish();
        }
    }

    private void execute(int view) {
        if (executed[view]) {
            return;
        }
        executed[view] = true;
        Proposal proposal = proposals[view];
        book.applyBlock(proposal.batch.op, proposal.batch.side, proposal.batch.tick,
                proposal.batch.qty, proposal.batch.id, proposal.batch.n);
        long bookHash = book.stateHash();
        long blockHash = mix(mix(mix(mix(FNV_OFF, chainHash), blockNumber), proposal.hash), bookHash);
        chainHash = blockHash;
        int number = blockNumber++;
        gate.openBlock();
        int bid = gate.bestBid(book);
        int ask = gate.bestAsk(book);
        gate.levelQty(book, Book.BUY, Math.max(bid, 0));
        gate.levelQty(book, Book.SELL, Math.max(ask, 0));
        boolean denied = false;
        try {
            gate.bestBid(book);
        } catch (BookGate.QuotaSpent expected) {
            denied = true;
        }
        if (!denied || book.stateHash() != bookHash) {
            fail(new IllegalStateException("quota read changed the book or was not limited"));
            return;
        }
        System.out.println("EXEC id=" + self + " view=" + view);
        System.out.println("BLOCK id=" + self
                + " number=" + number
                + " view=" + view
                + " batch=" + Long.toHexString(proposal.hash)
                + " book=" + Long.toHexString(bookHash)
                + " block=" + Long.toHexString(blockHash)
                + " bid=" + bid
                + " ask=" + ask
                + " denied=1");
        System.out.flush();
    }

    private void finish() {
        if (finished) {
            return;
        }
        for (int view = 0; view < dataViews; view++) {
            if (!executed[view]) {
                fail(new IllegalStateException("view " + view + " was not executed"));
                return;
            }
        }
        finished = true;
        System.out.println("CHAIN id=" + self + " hash=" + Long.toHexString(chainHash));
        System.out.println("HASH id=" + self + " hash=" + Long.toHexString(book.stateHash())
                + " trades=" + book.tradeCount);
        System.out.flush();
        done.countDown();
    }

    private void broadcast(byte[] message) {
        Link[] copy;
        synchronized (this) {
            copy = links.toArray(new Link[0]);
        }
        for (Link link : copy) {
            try {
                link.send(message);
            } catch (IOException e) {
                if (!finished) {
                    fail(e);
                }
            }
        }
    }

    private void fail(Exception error) {
        if (finished) {
            return;
        }
        finished = true;
        error.printStackTrace(System.err);
        System.err.println("FAIL id=" + self + " " + error.getMessage());
        System.exit(1);
    }

    static Batch batchFor(int view, int dataViews) {
        if (view >= dataViews) {
            return new Batch(0);
        }
        if (view == 0) {
            Batch batch = new Batch(16);
            for (int i = 0; i < 16; i++) {
                batch.op[i] = (byte) Book.PLACE;
                batch.side[i] = (i % 2 == 0) ? (byte) Book.BUY : (byte) Book.SELL;
                batch.tick[i] = (i % 2 == 0) ? 1000 + i : 8000 + i;
                batch.qty[i] = 4L;
            }
            return batch;
        }
        if (view == 1) {
            Batch batch = new Batch(10);
            batch.op[0] = (byte) Book.CANCEL;
            batch.id[0] = 1L;
            batch.op[1] = (byte) Book.AMEND;
            batch.id[1] = 2L;
            batch.tick[1] = 8001;
            batch.qty[1] = 2L;
            for (int i = 2; i < 10; i++) {
                batch.op[i] = (byte) Book.PLACE;
                batch.side[i] = (i % 2 == 0) ? (byte) Book.BUY : (byte) Book.SELL;
                batch.tick[i] = (i % 2 == 0) ? 2000 + i : 9000 + i;
                batch.qty[i] = 4L;
            }
            return batch;
        }
        Batch batch = new Batch(8);
        for (int i = 0; i < 8; i++) {
            batch.op[i] = (byte) Book.PLACE;
            batch.side[i] = (i % 2 == 0) ? (byte) Book.BUY : (byte) Book.SELL;
            batch.tick[i] = (i % 2 == 0) ? 3000 + view * 20 + i : 10000 + view * 20 + i;
            batch.qty[i] = 4L;
        }
        return batch;
    }

    static long hashBatch(long parent, int view, Batch batch) {
        long hash = mix(FNV_OFF, parent);
        hash = mix(hash, view);
        for (int i = 0; i < batch.n; i++) {
            hash = mix(hash, batch.op[i]);
            hash = mix(hash, batch.side[i]);
            hash = mix(hash, batch.tick[i]);
            hash = mix(hash, batch.qty[i]);
            hash = mix(hash, batch.id[i]);
        }
        return mix(hash, batch.n);
    }

    private static long mix(long hash, long value) {
        return (hash ^ value) * FNV;
    }

    private static byte[] hello(int id) {
        return frame(HELLO, out -> out.writeInt(id));
    }

    private static byte[] voteMessage(int view, long hash, int voter) {
        return frame(VOTE, out -> {
            out.writeInt(view);
            out.writeLong(hash);
            out.writeInt(voter);
        });
    }

    private static byte[] proposeMessage(Proposal proposal) {
        return frame(PROPOSE, out -> {
            out.writeInt(proposal.view);
            out.writeLong(proposal.parent);
            out.writeLong(proposal.hash);
            Batch batch = proposal.batch;
            out.writeInt(batch.n);
            for (int i = 0; i < batch.n; i++) {
                out.writeByte(batch.op[i]);
                out.writeByte(batch.side[i]);
                out.writeInt(batch.tick[i]);
                out.writeLong(batch.qty[i]);
                out.writeLong(batch.id[i]);
            }
        });
    }

    private static byte[] frame(int type, Writer writer) {
        try {
            ByteArrayOutputStream raw = new ByteArrayOutputStream();
            DataOutputStream out = new DataOutputStream(raw);
            out.writeByte(type);
            writer.write(out);
            out.flush();
            return raw.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static int arg(String[] args, String name, int fallback) {
        for (int i = 0; i < args.length - 1; i++) {
            if (name.equals(args[i])) {
                return Integer.parseInt(args[i + 1]);
            }
        }
        return fallback;
    }

    private interface Writer {
        void write(DataOutputStream out) throws IOException;
    }

    private static final class Batch {
        final int n;
        final byte[] op;
        final byte[] side;
        final int[] tick;
        final long[] qty;
        final long[] id;

        Batch(int n) {
            this.n = n;
            this.op = new byte[n];
            this.side = new byte[n];
            this.tick = new int[n];
            this.qty = new long[n];
            this.id = new long[n];
        }
    }

    private static final class Proposal {
        final int view;
        final long parent;
        final long hash;
        final Batch batch;
        boolean accepted;
        boolean certified;

        Proposal(int view, long parent, long hash, Batch batch) {
            this.view = view;
            this.parent = parent;
            this.hash = hash;
            this.batch = batch;
        }
    }

    private static final class Link {
        final DataInputStream in;
        final DataOutputStream out;

        Link(Socket socket) throws IOException {
            this.in = new DataInputStream(socket.getInputStream());
            this.out = new DataOutputStream(socket.getOutputStream());
        }

        synchronized void send(byte[] message) throws IOException {
            out.writeInt(message.length);
            out.write(message);
            out.flush();
        }
    }
}
