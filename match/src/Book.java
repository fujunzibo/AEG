/**
 * One market, in memory. The hot path never enters the EVM.
 *
 * A price is an integer tick. Each tick is a FIFO queue. Cancel finds the
 * order by its id and unlinks it; it does not search the queue. The id's low
 * 32 bits are the slot, and the high 32 bits are a generation so a recycled
 * slot cannot be cancelled by a stale id.
 *
 * Inside one block the only legal order is: all cancels, then all amends,
 * then all new orders. Calls from a contract do not belong in this class.
 */
public final class Book {
    public static final int PLACE = 1;
    public static final int CANCEL = 2;
    public static final int AMEND = 3;
    public static final int BUY = 0;
    public static final int SELL = 1;

    public static final int TICKS = 1 << 16;
    public static final int CAP = 1 << 18;
    private static final int NIL = -1;
    private static final long FNV = 0x100000001B3L;
    private static final long FNV_OFF = 0xcbf29ce484222325L;

    private final long[] qty = new long[CAP];
    private final int[] tick = new int[CAP];
    private final int[] next = new int[CAP];
    private final int[] prev = new int[CAP];
    private final int[] gen = new int[CAP];
    private final byte[] side = new byte[CAP];
    private final byte[] live = new byte[CAP];

    private final int[] bidHead = new int[TICKS];
    private final int[] bidTail = new int[TICKS];
    private final long[] bidQty = new long[TICKS];
    private final int[] askHead = new int[TICKS];
    private final int[] askTail = new int[TICKS];
    private final long[] askQty = new long[TICKS];

    private final long[] filledIds = new long[CAP];
    private int filledN;
    private int freeHead = NIL;
    private int bestBid = NIL;
    private int bestAsk = NIL;
    private long trace = FNV_OFF;

    public long tradeCount;
    public long tradeQty;

    public Book() {
        for (int i = 0; i < CAP - 1; i++) {
            next[i] = i + 1;
        }
        next[CAP - 1] = NIL;
        freeHead = 0;
        for (int i = 0; i < TICKS; i++) {
            bidHead[i] = NIL;
            bidTail[i] = NIL;
            askHead[i] = NIL;
            askTail[i] = NIL;
        }
    }

    public int bestBid() {
        return bestBid;
    }

    public int bestAsk() {
        return bestAsk;
    }

    /** Quantity resting at one tick. A contract read must not change the book. */
    public long levelQty(int orderSide, int orderTick) {
        if (orderTick < 0 || orderTick >= TICKS) {
            return 0L;
        }
        if (orderSide == BUY) {
            return bidQty[orderTick];
        }
        if (orderSide == SELL) {
            return askQty[orderTick];
        }
        return 0L;
    }

    public long trace() {
        return trace;
    }

    public boolean isLive(long id) {
        int slot = (int) id - 1;
        return alive(slot, id);
    }

    public long qtyOf(long id) {
        int slot = (int) id - 1;
        return alive(slot, id) ? qty[slot] : 0L;
    }

    public int tickOf(long id) {
        int slot = (int) id - 1;
        return alive(slot, id) ? tick[slot] : -1;
    }

    /** Fully filled makers since the previous drain, oldest first. */
    public int drainFilled(long[] dst) {
        int n = filledN;
        if (n > dst.length) {
            n = dst.length;
        }
        for (int i = 0; i < n; i++) {
            dst[i] = filledIds[i];
        }
        if (n < filledN) {
            int rest = filledN - n;
            System.arraycopy(filledIds, n, filledIds, 0, rest);
            filledN = rest;
        } else {
            filledN = 0;
        }
        return n;
    }

    /**
     * Rest what does not trade. Returns the new id, -1 if the whole quantity
     * traded, or 0 if the order was rejected.
     */
    public long place(int orderSide, int orderTick, long orderQty) {
        if (orderQty <= 0 || orderTick < 0 || orderTick >= TICKS
                || (orderSide != BUY && orderSide != SELL)) {
            return 0L;
        }
        long left = orderQty;
        if (orderSide == BUY) {
            while (left > 0 && bestAsk >= 0 && bestAsk <= orderTick) {
                long before = left;
                left = consume(SELL, bestAsk, left);
                if (askQty[bestAsk] == 0) {
                    pullAsk();
                }
                if (left == before) {
                    break;
                }
            }
        } else {
            while (left > 0 && bestBid >= 0 && bestBid >= orderTick) {
                long before = left;
                left = consume(BUY, bestBid, left);
                if (bidQty[bestBid] == 0) {
                    pullBid();
                }
                if (left == before) {
                    break;
                }
            }
        }
        if (left == 0) {
            mix(0xF11L);
            mix(orderQty);
            mix(orderTick);
            return -1L;
        }
        int slot = alloc();
        if (slot < 0) {
            mix(0xBEEFL);
            return left == orderQty ? 0L : -1L;
        }
        qty[slot] = left;
        tick[slot] = orderTick;
        side[slot] = (byte) orderSide;
        if (orderSide == BUY) {
            append(bidHead, bidTail, bidQty, orderTick, slot);
            if (orderTick > bestBid) {
                bestBid = orderTick;
            }
        } else {
            append(askHead, askTail, askQty, orderTick, slot);
            if (bestAsk < 0 || orderTick < bestAsk) {
                bestAsk = orderTick;
            }
        }
        long id = idOf(slot);
        mix(id);
        mix(left);
        mix(orderTick);
        return id;
    }

    /** Returns false when the id is missing or already filled. */
    public boolean cancel(long id) {
        int slot = (int) id - 1;
        if (!alive(slot, id)) {
            return false;
        }
        detach(slot);
        retire(slot);
        mix(id);
        mix(0xC1L);
        return true;
    }

    /**
     * A smaller quantity at the same tick keeps its place in line. A larger
     * quantity or a new tick goes to the back of that tick, then matches if
     * it crosses. Returns the same id when it still rests, -1 when it is
     * fully filled, or 0 when the id is unknown.
     */
    public long amend(long id, int newTick, long newQty) {
        int slot = (int) id - 1;
        if (!alive(slot, id)) {
            return 0L;
        }
        if (newQty <= 0) {
            cancel(id);
            return 0L;
        }
        if (newTick < 0 || newTick >= TICKS) {
            return 0L;
        }
        int orderSide = side[slot];
        int oldTick = tick[slot];
        long oldQty = qty[slot];
        if (newTick == oldTick && newQty == oldQty) {
            return id;
        }
        if (newTick == oldTick && newQty < oldQty) {
            qty[slot] = newQty;
            if (orderSide == BUY) {
                bidQty[oldTick] -= (oldQty - newQty);
            } else {
                askQty[oldTick] -= (oldQty - newQty);
            }
            mix(id);
            mix(newQty);
            mix(newTick);
            return id;
        }
        detach(slot);
        return reprice(slot, orderSide, newTick, newQty);
    }

    /**
     * Apply one block. Cancels happen first, then amends, then new orders.
     * Relative order inside each group is the order they arrived in.
     * New order ids are written back into {@code id}.
     */
    public int applyBlock(byte[] op, byte[] orderSide, int[] orderTick, long[] orderQty, long[] id, int n) {
        int applied = 0;
        for (int i = 0; i < n; i++) {
            if (op[i] == CANCEL && cancel(id[i])) {
                applied++;
            }
        }
        for (int i = 0; i < n; i++) {
            if (op[i] != AMEND) {
                continue;
            }
            long result = amend(id[i], orderTick[i], orderQty[i]);
            if (result != 0L) {
                applied++;
            }
            id[i] = result;
        }
        for (int i = 0; i < n; i++) {
            if (op[i] != PLACE) {
                continue;
            }
            long result = place(orderSide[i], orderTick[i], orderQty[i]);
            if (result != 0L) {
                applied++;
            }
            id[i] = result;
        }
        return applied;
    }

    /** End state, including FIFO order and the running trace of every fill. */
    public long stateHash() {
        long h = trace;
        h = walkSide(h, bidHead, bestBid, -1);
        h = walkSide(h, askHead, bestAsk, 1);
        h = mix(h, tradeCount);
        h = mix(h, tradeQty);
        h = mix(h, bestBid + 1L);
        h = mix(h, bestAsk + 1L);
        return h;
    }

    public int liveCount() {
        int n = 0;
        for (int i = 0; i < CAP; i++) {
            if (live[i] != 0) {
                n++;
            }
        }
        return n;
    }

    private long walkSide(long h, int[] head, int start, int dir) {
        if (start < 0) {
            return mix(h, 0x51DEL);
        }
        int guard = 0;
        for (int level = start; level >= 0 && level < TICKS; level += dir) {
            if (++guard > TICKS) {
                break;
            }
            for (int slot = head[level]; slot != NIL; slot = next[slot]) {
                h = mix(h, idOf(slot));
                h = mix(h, qty[slot]);
                h = mix(h, level);
            }
        }
        return h;
    }

    private long reprice(int slot, int orderSide, int newTick, long newQty) {
        long left = newQty;
        if (orderSide == BUY) {
            while (left > 0 && bestAsk >= 0 && bestAsk <= newTick) {
                long before = left;
                left = consume(SELL, bestAsk, left);
                if (bestAsk >= 0 && askQty[bestAsk] == 0) {
                    pullAsk();
                }
                if (left == before) {
                    break;
                }
            }
        } else {
            while (left > 0 && bestBid >= 0 && bestBid >= newTick) {
                long before = left;
                left = consume(BUY, bestBid, left);
                if (bestBid >= 0 && bidQty[bestBid] == 0) {
                    pullBid();
                }
                if (left == before) {
                    break;
                }
            }
        }
        long id = idOf(slot);
        if (left == 0) {
            if (filledN < filledIds.length) {
                filledIds[filledN++] = id;
            }
            retire(slot);
            mix(0xA3DL);
            mix(id);
            return -1L;
        }
        qty[slot] = left;
        tick[slot] = newTick;
        if (orderSide == BUY) {
            append(bidHead, bidTail, bidQty, newTick, slot);
            if (newTick > bestBid) {
                bestBid = newTick;
            }
        } else {
            append(askHead, askTail, askQty, newTick, slot);
            if (bestAsk < 0 || newTick < bestAsk) {
                bestAsk = newTick;
            }
        }
        mix(id);
        mix(left);
        mix(newTick);
        return id;
    }

    private long consume(int makerSide, int level, long want) {
        int[] head = makerSide == BUY ? bidHead : askHead;
        int[] tail = makerSide == BUY ? bidTail : askTail;
        long[] levelQty = makerSide == BUY ? bidQty : askQty;
        int slot = head[level];
        if (slot == NIL) {
            levelQty[level] = 0L;
            return want;
        }
        while (slot != NIL && want > 0) {
            long have = qty[slot];
            long fill = have <= want ? have : want;
            want -= fill;
            tradeCount++;
            tradeQty += fill;
            long makerId = idOf(slot);
            mix(makerId);
            mix(fill);
            mix(level);
            if (fill == have) {
                int nxt = next[slot];
                head[level] = nxt;
                if (nxt == NIL) {
                    tail[level] = NIL;
                } else {
                    prev[nxt] = NIL;
                }
                levelQty[level] -= have;
                qty[slot] = 0L;
                if (filledN < filledIds.length) {
                    filledIds[filledN++] = makerId;
                }
                retire(slot);
                slot = nxt;
            } else {
                qty[slot] = have - fill;
                levelQty[level] -= fill;
                break;
            }
        }
        return want;
    }

    private void pullBid() {
        int level = bestBid;
        while (level >= 0 && bidQty[level] == 0L) {
            level--;
        }
        bestBid = level;
    }

    private void pullAsk() {
        int level = bestAsk;
        if (level < 0) {
            return;
        }
        while (level < TICKS && askQty[level] == 0L) {
            level++;
        }
        bestAsk = level < TICKS ? level : NIL;
    }

    private void detach(int slot) {
        int orderTick = tick[slot];
        if (side[slot] == BUY) {
            unlink(bidHead, bidTail, bidQty, slot);
            if (bidQty[orderTick] == 0 && orderTick == bestBid) {
                pullBid();
            }
        } else {
            unlink(askHead, askTail, askQty, slot);
            if (askQty[orderTick] == 0 && orderTick == bestAsk) {
                pullAsk();
            }
        }
    }

    private void unlink(int[] head, int[] tail, long[] levelQty, int slot) {
        int orderTick = tick[slot];
        int older = prev[slot];
        int newer = next[slot];
        if (older == NIL) {
            head[orderTick] = newer;
        } else {
            next[older] = newer;
        }
        if (newer == NIL) {
            tail[orderTick] = older;
        } else {
            prev[newer] = older;
        }
        levelQty[orderTick] -= qty[slot];
        next[slot] = NIL;
        prev[slot] = NIL;
    }

    private void append(int[] head, int[] tail, long[] levelQty, int orderTick, int slot) {
        int last = tail[orderTick];
        prev[slot] = last;
        next[slot] = NIL;
        if (last == NIL) {
            head[orderTick] = slot;
        } else {
            next[last] = slot;
        }
        tail[orderTick] = slot;
        levelQty[orderTick] += qty[slot];
    }

    private int alloc() {
        int slot = freeHead;
        if (slot == NIL) {
            return NIL;
        }
        freeHead = next[slot];
        next[slot] = NIL;
        prev[slot] = NIL;
        live[slot] = 1;
        return slot;
    }

    private void retire(int slot) {
        live[slot] = 0;
        gen[slot]++;
        next[slot] = freeHead;
        prev[slot] = NIL;
        freeHead = slot;
    }

    private boolean alive(int slot, long id) {
        return slot >= 0 && slot < CAP && live[slot] != 0 && gen[slot] == (int) (id >>> 32);
    }

    private long idOf(int slot) {
        return ((long) gen[slot] << 32) | (slot + 1L);
    }

    private void mix(long value) {
        trace = mix(trace, value);
    }

    private static long mix(long hash, long value) {
        return (hash ^ value) * FNV;
    }
}
