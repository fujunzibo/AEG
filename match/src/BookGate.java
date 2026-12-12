/**
 * The only way a contract reads the book. Each block allows {@link #READS}
 * calls. The next call waits for the next block. Matching does not use this
 * gate and does not stop when the quota is spent.
 *
 * Precompile 0x0000000000000000000000000000000000000100.
 */
public final class BookGate {
    public static final int READS = 4;
    public static final String PRECOMPILE = "0x0000000000000000000000000000000000000100";

    private int left;

    public void openBlock() {
        left = READS;
    }

    public int bestBid(Book book) {
        charge();
        return book.bestBid();
    }

    public int bestAsk(Book book) {
        charge();
        return book.bestAsk();
    }

    public long levelQty(Book book, int side, int tick) {
        charge();
        return book.levelQty(side, tick);
    }

    public int remaining() {
        return left;
    }

    private void charge() {
        if (left <= 0) {
            throw new QuotaSpent();
        }
        left--;
    }

    public static final class QuotaSpent extends RuntimeException {
        public QuotaSpent() {
            super("订单簿读取配额已用完，等到下一个区块");
        }
    }
}
