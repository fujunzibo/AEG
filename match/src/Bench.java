/**
 * Single-market driver for the native book.
 *
 * {@code test} checks price-time priority, cancel-by-id, amend, block order
 * (cancels, then amends, then new orders), and that a second run of the same
 * seed reproduces the book.
 *
 * {@code soak <seconds>} keeps one market at a steady size and counts
 * successful places and cancels. The printed seed, op count, and hash are
 * enough to repeat the run with {@code verify}.
 */
public final class Bench {
    private static final int QTY = 4;
    private static final int MID = Book.TICKS / 2;

    public static void main(String[] args) {
        if (args.length == 0 || "test".equals(args[0])) {
            test();
            return;
        }
        if ("soak".equals(args[0])) {
            int seconds = args.length > 1 ? Integer.parseInt(args[1]) : 5;
            long seed = args.length > 2 ? Long.parseUnsignedLong(args[2]) : 0xA391_200025L;
            soak(seconds, seed);
            return;
        }
        if ("verify".equals(args[0])) {
            long seed = Long.parseUnsignedLong(args[1]);
            long ops = Long.parseUnsignedLong(args[2]);
            long expect = Long.parseUnsignedLong(args[3], 16);
            long got = execute(seed, ops).stateHash();
            if (got != expect) {
                System.out.println("MISMATCH got=" + Long.toHexString(got));
                System.exit(1);
            }
            System.out.println("REPLAY OK hash=" + Long.toHexString(got));
            return;
        }
        System.out.println("usage: Bench test | soak <seconds> [seed] | verify <seed> <ops> <hexHash>");
        System.exit(2);
    }

    private static void test() {
        priceTime();
        cancelAndAmend();
        blockPutsCancelsFirst();
        long h1 = execute(0xA391_200025L, 1_000_000L).stateHash();
        long h2 = execute(0xA391_200025L, 1_000_000L).stateHash();
        check(h1 == h2, "replay of 1000000 ops");
        Book once = execute(7L, 100_000L);
        check(once.liveCount() > 0, "book still has resting orders");
        System.out.println("TEST OK");
    }

    private static void priceTime() {
        Book book = new Book();
        long a = book.place(Book.BUY, 100, 5);
        long b = book.place(Book.BUY, 100, 7);
        long sold = book.place(Book.SELL, 100, 6);
        check(sold == -1L, "sell fully filled");
        check(!book.isLive(a), "older bid filled first");
        check(book.qtyOf(b) == 6L, "newer bid keeps the remainder");
        check(book.tradeCount == 2L && book.tradeQty == 6L, "two fills, six contracts");
        check(book.bestBid() == 100, "bid level remains");

        long ask = book.place(Book.SELL, 105, 4);
        long buy = book.place(Book.BUY, 106, 10);
        check(book.qtyOf(buy) == 6L, "aggressive buy rests the remainder");
        check(!book.isLive(ask), "ask was taken");
        check(book.tickOf(buy) == 106, "remainder keeps its limit");
    }

    private static void cancelAndAmend() {
        Book book = new Book();
        long a = book.place(Book.BUY, 100, 5);
        long b = book.place(Book.BUY, 100, 7);
        check(book.cancel(a), "cancel by id");
        check(!book.cancel(a), "stale cancel does not hit the recycled slot");
        long sold = book.place(Book.SELL, 100, 3);
        check(sold == -1L, "sell hits the remaining bid");
        check(book.qtyOf(b) == 4L, "cancelled order did not trade");

        long reduced = book.amend(b, 100, 2);
        check(reduced == b, "smaller qty keeps the id and its place");
        long c = book.place(Book.BUY, 100, 9);
        long hit = book.place(Book.SELL, 100, 2);
        check(hit == -1L, "sell filled");
        check(!book.isLive(b), "reduced order was still first in line");
        check(book.qtyOf(c) == 9L, "later order was not touched");

        long moved = book.amend(c, 101, 9);
        check(moved == c, "reprice keeps the id");
        check(book.tickOf(c) == 101 && book.bestBid() == 101, "new tick is the best bid");
        long d = book.place(Book.BUY, 101, 1);
        long grown = book.amend(c, 101, 12);
        check(grown == c, "larger qty keeps the id but loses its place");
        long take = book.place(Book.SELL, 101, 1);
        check(take == -1L && !book.isLive(d) && book.qtyOf(c) == 12L, "the order that grew is now behind the newer one");
        check(!book.cancel(a), "old id does not cancel the order now in that slot");
    }

    private static void blockPutsCancelsFirst() {
        Book book = new Book();
        long a = book.place(Book.BUY, 100, 5);
        long b = book.place(Book.BUY, 100, 5);
        byte[] op = {Book.PLACE, Book.CANCEL};
        byte[] side = {Book.SELL, 0};
        int[] tick = {100, 0};
        long[] qty = {5L, 0L};
        long[] id = {0L, a};
        book.applyBlock(op, side, tick, qty, id, 2);
        check(book.tradeCount == 1L, "the sell still trades");
        check(!book.isLive(a), "cancel removed A before the sell");
        check(book.qtyOf(b) == 0L, "the sell traded with B, not with A");
        check(id[0] == -1L, "sell fully filled");

        Book book2 = new Book();
        long a2 = book2.place(Book.BUY, 100, 5);
        byte[] op2 = {Book.PLACE, Book.AMEND};
        byte[] side2 = {Book.SELL, 0};
        int[] tick2 = {100, 99};
        long[] qty2 = {5L, 5L};
        long[] id2 = {0L, a2};
        book2.applyBlock(op2, side2, tick2, qty2, id2, 2);
        check(book2.tradeCount == 0L, "amend moves the bid away before the new sell");
        check(book2.tickOf(a2) == 99, "amended bid rests at 99");
        check(book2.isLive(id2[0]) && book2.tickOf(id2[0]) == 100, "sell rests at 100");
    }

    private static void soak(int seconds, long seed) {
        Thread.currentThread().setPriority(Thread.MAX_PRIORITY);
        execute(seed, 2_000_000L);
        Run run = measure(seed, seconds);
        long avg = run.done / Math.max(1, seconds);
        System.out.println("RESULT done=" + run.done
                + " attempts=" + run.ops
                + " seconds=" + seconds
                + " avg=" + avg
                + " min1s=" + run.min1s
                + " places=" + run.places
                + " cancels=" + run.cancels
                + " takes=" + run.takes
                + " hash=" + Long.toHexString(run.hash));
        System.out.println("VERIFY java Bench verify " + seed + " " + run.ops + " " + Long.toHexString(run.hash));
        if (run.min1s < 1_000_000L) {
            System.out.println("BELOW 1000000 per one-second window");
            System.exit(3);
        }
    }

    private static Run measure(long seed, int seconds) {
        Book book = new Book();
        Live live = new Live();
        Rng rng = new Rng(seed);
        long[] filled = new long[64];
        seed(book, live);
        long deadline = System.nanoTime() + seconds * 1_000_000_000L;
        long window = System.nanoTime();
        long ops = 0L;
        long done = 0L;
        long places = 0L;
        long cancels = 0L;
        long takes = 0L;
        long windowDone = 0L;
        long min1s = Long.MAX_VALUE;
        int fullWindows = 0;
        while (true) {
            int kind = (int) (rng.next() & 63);
            boolean ok;
            if (kind < 29) {
                ok = cancelOne(book, live, rng);
                if (ok) {
                    cancels++;
                }
            } else if (kind < 32) {
                ok = takeOne(book, live, rng, filled);
                if (ok) {
                    takes++;
                }
            } else {
                ok = placePassive(book, live, rng);
                if (ok) {
                    places++;
                }
            }
            ops++;
            if (ok) {
                done++;
            }
            if ((ops & 1023L) == 0L) {
                long now = System.nanoTime();
                if (now - window >= 1_000_000_000L) {
                    long rate = done - windowDone;
                    if (rate < min1s) {
                        min1s = rate;
                    }
                    fullWindows++;
                    if (fullWindows % 10 == 0) {
                        System.out.println("sec " + fullWindows + " done " + done + " rate " + rate + " min " + min1s);
                    }
                    window = now;
                    windowDone = done;
                }
                if (now >= deadline) {
                    break;
                }
            }
        }
        Run run = new Run();
        run.ops = ops;
        run.done = done;
        run.places = places;
        run.cancels = cancels;
        run.takes = takes;
        run.min1s = fullWindows == 0 ? 0L : min1s;
        run.hash = book.stateHash();
        return run;
    }

    static Book execute(long seed, long ops) {
        Book book = new Book();
        Live live = new Live();
        Rng rng = new Rng(seed);
        long[] filled = new long[64];
        seed(book, live);
        for (long i = 0; i < ops; i++) {
            int kind = (int) (rng.next() & 63);
            if (kind < 29) {
                cancelOne(book, live, rng);
            } else if (kind < 32) {
                takeOne(book, live, rng, filled);
            } else {
                placePassive(book, live, rng);
            }
        }
        return book;
    }

    private static void seed(Book book, Live live) {
        for (int i = 0; i < 100; i++) {
            for (int k = 0; k < 400; k++) {
                live.add(book.place(Book.BUY, MID - 1 - i, QTY));
                live.add(book.place(Book.SELL, MID + i, QTY));
            }
        }
    }

    private static boolean placePassive(Book book, Live live, Rng rng) {
        int side = (rng.next() & 1L) == 0L ? Book.BUY : Book.SELL;
        int tick;
        if (side == Book.BUY) {
            int top = book.bestAsk() >= 0 ? book.bestAsk() - 1 : book.bestBid();
            if (top < 0) {
                top = MID;
            }
            tick = top - (int) (rng.next() & 31L);
        } else {
            int top = book.bestBid() >= 0 ? book.bestBid() + 1 : book.bestAsk();
            if (top < 0) {
                top = MID;
            }
            tick = top + (int) (rng.next() & 31L);
        }
        if (tick < 0) {
            tick = 0;
        } else if (tick >= Book.TICKS) {
            tick = Book.TICKS - 1;
        }
        long id = book.place(side, tick, QTY);
        drain(book, live, live.scratch);
        if (id > 0L) {
            live.add(id);
            return true;
        }
        return id == -1L;
    }

    private static boolean cancelOne(Book book, Live live, Rng rng) {
        long id = live.pick(rng.next());
        if (id == 0L) {
            return false;
        }
        boolean ok = book.cancel(id);
        live.remove(id);
        return ok;
    }

    private static boolean takeOne(Book book, Live live, Rng rng, long[] filled) {
        int side = (rng.next() & 1L) == 0L ? Book.BUY : Book.SELL;
        int tick = side == Book.BUY ? book.bestAsk() : book.bestBid();
        if (tick < 0) {
            return placePassive(book, live, rng);
        }
        long id = book.place(side, tick, QTY);
        drain(book, live, filled);
        if (id > 0L) {
            live.add(id);
        }
        return true;
    }

    private static void drain(Book book, Live live, long[] filled) {
        int n = book.drainFilled(filled);
        for (int i = 0; i < n; i++) {
            live.remove(filled[i]);
        }
    }

    private static void check(boolean ok, String name) {
        if (!ok) {
            throw new IllegalStateException(name);
        }
    }

    private static final class Run {
        long ops;
        long done;
        long places;
        long cancels;
        long takes;
        long min1s;
        long hash;
    }

    static final class Rng {
        private long state;

        Rng(long seed) {
            state = seed == 0L ? 0x9E3779B97F4A7C15L : seed;
        }

        long next() {
            long x = state;
            x ^= x << 7;
            x ^= x >>> 9;
            x ^= x << 8;
            state = x;
            return x;
        }
    }

    static final class Live {
        final long[] ids = new long[Book.CAP];
        final int[] pos = new int[Book.CAP];
        final long[] scratch = new long[64];
        int n;

        Live() {
            for (int i = 0; i < pos.length; i++) {
                pos[i] = -1;
            }
        }

        void add(long id) {
            if (id <= 0L) {
                return;
            }
            int slot = (int) id - 1;
            if (slot < 0 || slot >= pos.length || pos[slot] >= 0) {
                return;
            }
            pos[slot] = n;
            ids[n++] = id;
        }

        void remove(long id) {
            if (id <= 0L) {
                return;
            }
            int slot = (int) id - 1;
            if (slot < 0 || slot >= pos.length) {
                return;
            }
            int at = pos[slot];
            if (at < 0) {
                return;
            }
            int last = --n;
            long moved = ids[last];
            ids[at] = moved;
            pos[(int) moved - 1] = at;
            pos[slot] = -1;
        }

        long pick(long rng) {
            if (n == 0) {
                return 0L;
            }
            int i = (int) Long.remainderUnsigned(rng, n);
            return ids[i];
        }
    }
}
