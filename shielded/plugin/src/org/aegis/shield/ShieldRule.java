package org.aegis.shield;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import org.apache.tuweni.bytes.Bytes;
import org.hyperledger.besu.datatypes.Address;
import org.hyperledger.besu.datatypes.Transaction;
import org.hyperledger.besu.plugin.services.txvalidator.TransactionValidationRule;

final class ShieldRule implements TransactionValidationRule {
    static final Bytes SELECTOR = Bytes.fromHexString("0xe750872d");

    private final Path poolFile;
    private final Path retiredFile;
    private final ShieldDaemon daemon;

    ShieldRule(final Path pluginDir, final ShieldDaemon daemon) {
        this.poolFile = pluginDir.resolve("shield-pool.address");
        this.retiredFile = pluginDir.resolve("shield-pool.retired");
        this.daemon = daemon;
    }

    @Override
    public Optional<String> validate(final Transaction transaction) {
        final Optional<? extends Address> to = transaction.getTo();
        if (to.isEmpty()) {
            return Optional.empty();
        }
        final Address retired = readAddress(retiredFile);
        if (retired != null && retired.equals(to.get())) {
            return Optional.of("旧隐私池已停用");
        }
        final Address pool = readAddress(poolFile);
        if (pool == null || !pool.equals(to.get())) {
            return Optional.empty();
        }
        final Bytes payload = transaction.getPayload();
        if (payload == null || payload.size() < 4 || !payload.slice(0, 4).equals(SELECTOR)) {
            return Optional.empty();
        }
        try {
            final String error = daemon.check(payload.toUnprefixedHexString(), transaction.getValue().getAsBigInteger().toString());
            return error == null ? Optional.empty() : Optional.of(error);
        } catch (final IOException failure) {
            return Optional.of("屏蔽证明验证器没有响应");
        }
    }

    private Address readAddress(final Path file) {
        if (!Files.isRegularFile(file)) {
            return null;
        }
        try {
            final String text = Files.readString(file).trim();
            if (text.isEmpty()) {
                return null;
            }
            return Address.fromHexString(text.startsWith("0x") ? text : "0x" + text);
        } catch (final IOException failure) {
            return null;
        }
    }
}
