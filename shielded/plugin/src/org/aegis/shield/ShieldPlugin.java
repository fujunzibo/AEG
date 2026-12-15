package org.aegis.shield;

import java.nio.file.Path;
import java.util.Optional;
import org.hyperledger.besu.plugin.BesuPlugin;
import org.hyperledger.besu.plugin.ServiceManager;
import org.hyperledger.besu.plugin.services.TransactionValidatorService;

public class ShieldPlugin implements BesuPlugin {
    private ShieldDaemon daemon;

    @Override
    public void register(final ServiceManager context) {
        final Path pluginDir = pluginDir();
        final Optional<TransactionValidatorService> service =
                context.getService(TransactionValidatorService.class);
        service.ifPresent(validator -> {
            this.daemon = new ShieldDaemon(pluginDir);
            validator.registerTransactionValidatorRule(new ShieldRule(pluginDir, this.daemon));
        });
    }

    @Override
    public void start() {
        if (daemon != null) {
            daemon.start();
        }
    }

    @Override
    public void stop() {
        if (daemon != null) {
            daemon.stop();
        }
    }

    private static Path pluginDir() {
        final String configured = System.getProperty("besu.plugins.dir");
        if (configured != null && !configured.isBlank()) {
            return Path.of(configured);
        }
        return Path.of("plugins");
    }
}
