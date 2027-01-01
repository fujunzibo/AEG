package org.aegis.shield;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;

final class ShieldDaemon {
    private final Path binary;
    private Process process;
    private BufferedWriter input;
    private BufferedReader output;

    ShieldDaemon(final Path pluginDir) {
        final String name = System.getProperty("os.name", "").toLowerCase().contains("win")
                ? "aegis-shield.exe"
                : "aegis-shield";
        this.binary = pluginDir.resolve(name);
    }

    synchronized void start() {
        if (!Files.isRegularFile(binary)) {
            return;
        }
        if (process != null && process.isAlive()) {
            return;
        }
        try {
            this.process = new ProcessBuilder(binary.toString(), "serve")
                    .redirectErrorStream(false)
                    .start();
            this.input = new BufferedWriter(new OutputStreamWriter(process.getOutputStream(), StandardCharsets.UTF_8));
            this.output = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8));
        } catch (final IOException failure) {
            this.process = null;
        }
    }

    synchronized void stop() {
        if (process != null) {
            process.destroy();
            try {
                process.waitFor(2, TimeUnit.SECONDS);
            } catch (final InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            }
            process = null;
        }
    }

    synchronized String check(final String payloadHex, final String valueWei) throws IOException {
        start();
        if (process == null || !process.isAlive() || input == null || output == null) {
            return "屏蔽证明验证器没有启动";
        }
        input.write(payloadHex);
        input.write(' ');
        input.write(valueWei);
        input.newLine();
        input.flush();
        final String line = output.readLine();
        if (line == null) {
            stop();
            return "屏蔽证明验证器已退出";
        }
        if (line.equals("OK")) {
            return null;
        }
        return line.startsWith("ERR ") ? line.substring(4) : line;
    }
}
