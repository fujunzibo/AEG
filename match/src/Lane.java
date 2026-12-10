/**
 * Orders instructions, then matches. Validators vote on the block hash.
 * The book is not touched until a block has two certified children
 * (a three-block chain). Inside a committed block the order is fixed:
 * cancels, then amends, then new orders.
 *
 * This process is one machine. The measured delay is the pipeline on this
 * machine, not a round trip between rooms.
 */
public final class Lane {
    static final int VALIDATORS = 4;
    static final int QUORUM = 3;
    static final int BATCH = 512;
    static final int CAP = 1 << 20;
    private static final long FNV = 0x100000001B3L;
    private static final long FNV_OFF = 0xcbf29ce484222325L;

    private final byte[] op = new byte[CAP];
    private final byte[] side = new byte[CAP];
    private final int[] tick = new int[CAP];
    private final long[] qty = new long[CAP];
    private final long[] id = new long[CAP];
    private final long[] submittedAt = new long[CAP];
    private int pendingAt;
    private int logAt;

    private final int[] blockStart = new int[CAP / 8];
    private final int[] blockCount = new int[CAP / 8];
    private final long[] blockHash = new long[CAP / 8];
    private final long[] parentOf = new long[CAP / 8];
    private final boolean[] committed = new boolean[CAP / 8];
    private int views;

    private final byte[] execOp = new byte[BATCH];
    private final byte[] execSide = new byte[BATCH];
    private final int[] execTick = new int[BATCH];
    private final long[] execQty = new long[BATCH];
    private final long[] execId = new long[BATCH];
    private final int[] order = new int[BATCH];
    private final long[] movedAt = new long[BATCH];

    private final long[] live = new long[Book.CAP];
    private int liveN;

    private final Book book = new Book();
    private final long[] latency = new long[CAP];
    private int latencyN;
    private int voting = VALIDATORS;
    private long highQc;

    public static void main(String[] args) {
        votesDoNotTrade();
        twoVotesDoNotCommit();
        long[] fast = new Lane().run(100_000, 0L);
        report("local", fast);
        long[] paced = new Lane().run(8_192, 5_000_000L);
        report("paced-5ms", paced);
    }

    /** A crossing pair stays untraded until the third certified block. */
    static void votesDoNotTrade() {
        Lane lane = new Lane();
        lane.submit(Book.PLACE, Book.BUY, 100, 5, 0L);
        lane.submit(Book.PLACE, Book.SELL, 100, 5, 0L);
        lane.propose();
        if (lane.book.tradeCount != 0L) {
            throw new IllegalStateException("voted block was executed");
        }
        lane.propose();
        if (lane.book.tradeCount != 0L) {
            throw new IllegalStateException("second vote executed the block");
        }
        lane.propose();
        if (lane.book.tradeCount != 1L || lane.book.tradeQty != 5L) {
            throw new IllegalStateException("third certificate did not commit the match");
        }
        long again = replay(lane).stateHash();
        if (again != lane.book.stateHash()) {
            throw new IllegalStateException("committed log did not replay");
        }
        System.out.println("LANE COMMIT OK hash=" + Long.toHexString(again));
    }

    static void twoVotesDoNotCommit() {
        Lane lane = new Lane();
        lane.voting = 2;
        lane.submit(Book.PLACE, Book.BUY, 100, 5, 0L);
        lane.submit(Book.PLACE, Book.SELL, 100, 5, 0L);
        if (lane.propose()) {
            throw new IllegalStateException("quorum formed without 3 votes");
        }
        lane.propose();
        lane.propose();
        if (lane.book.tradeCount != 0L) {
            throw new IllegalStateException("block committed without a quorum");
        }
        System.out.println("LANE QUORUM OK");
    }

    /** @param gapNs minimum time from one certified block to the next. 0 means as fast as this core. */
    long[] run(int orders, long gapNs) {
        int guard = 0;
        while (latencyN < orders && guard++ < orders * 4) {
            fill(orders);
            long start = System.nanoTime();
            if (!propose()) {
                throw new IllegalStateException("quorum lost during the paced run");
            }
            long spent = System.nanoTime() - start;
            if (gapNs > spent) {
                sleep(gapNs - spent);
            }
        }
        propose();
        propose();
        long[] out = new long[latencyN];
        System.arraycopy(latency, 0, out, 0, latencyN);
        long replayHash = replay(this).stateHash();
        if (replayHash != book.stateHash()) {
            throw new IllegalStateException("replay mismatch");
        }
        return out;
    }

    private void fill(int orders) {
        while (pendingCount() < BATCH && logAt + pendingCount() < orders) {
            if (liveN > 2048 && ((liveN & 1) == 0)) {
                int pick = liveN - 1;
                submit(Book.CANCEL, 0, 0, 0L, live[pick]);
                liveN = pick;
            } else {
                int side = (logAt & 1) == 0 ? Book.BUY : Book.SELL;
                int price = side == Book.BUY ? 1_000 : 2_000;
                submit(Book.PLACE, side, price, 4L, 0L);
            }
        }
    }

    private int pendingCount() {
        return pendingAt - logAt;
    }

    private void submit(int orderOp, int orderSide, int orderTick, long orderQty, long orderId) {
        int at = pendingAt++;
        if (at >= CAP) {
            throw new IllegalStateException("lane full");
        }
        op[at] = (byte) orderOp;
        side[at] = (byte) orderSide;
        tick[at] = orderTick;
        qty[at] = orderQty;
        id[at] = orderId;
        submittedAt[at] = System.nanoTime();
    }

    /** @return false when this view does not get a quorum. The book is unchanged in that case. */
    boolean propose() {
        int count = Math.min(BATCH, pendingAt - logAt);
        int start = logAt;
        arrange(start, count);
        long parent = views == 0 ? 0L : blockHash[views - 1];
        long hash = hashBlock(parent, views, start, count);
        int votes = 0;
        for (int replica = 0; replica < voting && replica < VALIDATORS; replica++) {
            if (parent == highQc || views == 0) {
                votes++;
            }
        }
        if (votes < QUORUM) {
            return false;
        }
        blockStart[views] = start;
        blockCount[views] = count;
        blockHash[views] = hash;
        parentOf[views] = parent;
        highQc = hash;
        logAt = start + count;
        views++;
        int commitView = views - 3;
        if (commitView >= 0 && !committed[commitView]
                && parentLinks(commitView)) {
            execute(commitView);
        }
        return true;
    }

    private boolean parentLinks(int view) {
        return parentOf[view + 1] == blockHash[view]
                && parentOf[view + 2] == blockHash[view + 1];
    }

    private void execute(int view) {
        committed[view] = true;
        int start = blockStart[view];
        int count = blockCount[view];
        if (count == 0) {
            return;
        }
        for (int i = 0; i < count; i++) {
            execOp[i] = op[start + i];
            execSide[i] = side[start + i];
            execTick[i] = tick[start + i];
            execQty[i] = qty[start + i];
            execId[i] = id[start + i];
        }
        book.applyBlock(execOp, execSide, execTick, execQty, execId, count);
        long now = System.nanoTime();
        for (int i = 0; i < count; i++) {
            if (op[start + i] == Book.PLACE && execId[i] > 0L && liveN < live.length) {
                live[liveN++] = execId[i];
            }
            latency[latencyN++] = now - submittedAt[start + i];
        }
    }

    /** Cancels, then amends, then places. Arrival order is kept inside each group. */
    private void arrange(int start, int count) {
        int w = 0;
        for (int pass = 0; pass < 3; pass++) {
            byte want = (byte) (pass == 0 ? Book.CANCEL : pass == 1 ? Book.AMEND : Book.PLACE);
            for (int i = 0; i < count; i++) {
                if (op[start + i] == want) {
                    order[w++] = i;
                }
            }
        }
        for (int i = 0; i < count; i++) {
            int from = order[i];
            execOp[i] = op[start + from];
            execSide[i] = side[start + from];
            execTick[i] = tick[start + from];
            execQty[i] = qty[start + from];
            execId[i] = id[start + from];
            movedAt[i] = submittedAt[start + from];
        }
        for (int i = 0; i < count; i++) {
            op[start + i] = execOp[i];
            side[start + i] = execSide[i];
            tick[start + i] = execTick[i];
            qty[start + i] = execQty[i];
            id[start + i] = execId[i];
            submittedAt[start + i] = movedAt[i];
        }
    }

    private long hashBlock(long parent, int view, int start, int count) {
        long h = mix(FNV_OFF, parent);
        h = mix(h, view);
        for (int i = 0; i < count; i++) {
            h = mix(h, op[start + i]);
            h = mix(h, side[start + i]);
            h = mix(h, tick[start + i]);
            h = mix(h, qty[start + i]);
            h = mix(h, id[start + i]);
        }
        h = mix(h, count);
        return h;
    }

    private static long mix(long hash, long value) {
        return (hash ^ value) * FNV;
    }

    static Book replay(Lane lane) {
        Book copy = new Book();
        byte[] bop = new byte[BATCH];
        byte[] bside = new byte[BATCH];
        int[] btick = new int[BATCH];
        long[] bqty = new long[BATCH];
        long[] bid = new long[BATCH];
        for (int view = 0; view < lane.views; view++) {
            if (!lane.committed[view]) {
                continue;
            }
            int start = lane.blockStart[view];
            int count = lane.blockCount[view];
            for (int i = 0; i < count; i++) {
                bop[i] = lane.op[start + i];
                bside[i] = lane.side[start + i];
                btick[i] = lane.tick[start + i];
                bqty[i] = lane.qty[start + i];
                bid[i] = lane.id[start + i];
            }
            copy.applyBlock(bop, bside, btick, bqty, bid, count);
        }
        return copy;
    }

    private static void sleep(long ns) {
        long ms = ns / 1_000_000L;
        int extra = (int) (ns % 1_000_000L);
        try {
            Thread.sleep(ms, extra);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    private static void report(String name, long[] samples) {
        int n = samples.length;
        java.util.Arrays.sort(samples);
        long median = samples[n / 2];
        long p99 = samples[(int) ((n - 1) * 0.99)];
        System.out.println(name
                + " n=" + n
                + " median_us=" + (median / 1_000L)
                + " p99_us=" + (p99 / 1_000L)
                + " median_ms=" + (median / 1_000_000L)
                + " p99_ms=" + (p99 / 1_000_000L));
        if (median >= 200_000_000L || p99 >= 900_000_000L) {
            throw new IllegalStateException(name + " slower than the local budget");
        }
    }
}
