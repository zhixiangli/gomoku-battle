package com.zhixiangli.gomoku.console;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.Appender;
import ch.qos.logback.core.ConsoleAppender;
import ch.qos.logback.core.FileAppender;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.zhixiangli.gomoku.console.common.FakeAgentMain;
import org.apache.commons.cli.DefaultParser;
import org.apache.commons.cli.ParseException;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import org.slf4j.LoggerFactory;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.TimeUnit;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

public class ConsoleBootstrapTest {

    @Rule
    public final TemporaryFolder tempFolder = new TemporaryFolder();

    private Path writeProperties(final String name, final String content) throws Exception {
        final Path file = tempFolder.newFile(name).toPath();
        Files.writeString(file, content, StandardCharsets.UTF_8);
        return file;
    }

    private static RunResult invoke(final String... args) throws Exception {
        final ByteArrayOutputStream outBuf = new ByteArrayOutputStream();
        final ByteArrayOutputStream errBuf = new ByteArrayOutputStream();
        final int code = ConsoleBootstrap.run(
                args,
                new PrintStream(outBuf, true, StandardCharsets.UTF_8),
                new PrintStream(errBuf, true, StandardCharsets.UTF_8));
        return new RunResult(code, outBuf.toString(StandardCharsets.UTF_8), errBuf.toString(StandardCharsets.UTF_8));
    }

    private record RunResult(int exitCode, String stdout, String stderr) {
    }

    @Test
    public void commandLineRequiresPlayerConfiguration() {
        try {
            new DefaultParser().parse(ConsoleBootstrap.createOptions(), new String[0]);
            fail("Expected the player configuration option to be required");
        } catch (final ParseException expected) {
            // expected
        }
    }

    @Test
    public void configureLoggingLoadsConsoleLogbackConfig() {
        assertNull("Console module must not ship /logback.xml or it shadows dependent fat JARs",
                ConsoleBootstrap.class.getResource("/logback.xml"));
        final URL configUrl = ConsoleBootstrap.class.getResource(ConsoleBootstrap.LOGBACK_CONFIG_RESOURCE);
        assertNotNull("Expected console logback resource on classpath", configUrl);
        final LoggerContext context = new LoggerContext();
        try {
            ConsoleBootstrap.configureLogging(context, configUrl);
            final Logger root = context.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);
            assertEquals(Level.INFO, root.getLevel());
            final Appender<ILoggingEvent> fileAppender = root.getAppender("FILE");
            assertTrue(fileAppender instanceof FileAppender);
            assertEquals("log/gomoku-battle-console.log", ((FileAppender<ILoggingEvent>) fileAppender).getFile());
            final Appender<ILoggingEvent> consoleAppender = root.getAppender("STDOUT");
            assertTrue(consoleAppender instanceof ConsoleAppender);
            assertEquals("System.err", ((ConsoleAppender<ILoggingEvent>) consoleAppender).getTarget());
        } finally {
            context.stop();
        }
    }

    @Test
    public void runsSwappedSidesTournamentAndEmitsJsonlAndScoreboard() throws Exception {
        final Path config = writeProperties("tourney.properties",
                "agent.row0.name=Row Zero\n"
                        + "agent.row0.cmd=" + FakeAgentMain.propertiesCommand("play-row", "0") + "\n"
                        + "agent.row1.name=Row One\n"
                        + "agent.row1.cmd=" + FakeAgentMain.propertiesCommand("play-row", "1") + "\n");
        final Path logOut = tempFolder.getRoot().toPath().resolve("nested/results.jsonl");

        final RunResult result = invoke(
                "-player", config.toString(),
                "--games", "2",
                "--black", "row0",
                "--white", "row1",
                "--swap-sides",
                "--timeout-ms", "10000",
                "--log-out", logOut.toString());

        assertEquals("stderr: " + result.stderr(), 0, result.exitCode());
        assertTrue(result.stdout().contains("| Agent | Wins | Losses | Draws | Failures | Elo |"));
        assertTrue(result.stdout().contains("Row Zero (`row0`)"));
        assertTrue(result.stdout().contains("Row One (`row1`)"));

        final List<String> lines = Files.readAllLines(logOut, StandardCharsets.UTF_8);
        assertEquals(2, lines.size());

        final JsonObject game1 = JsonParser.parseString(lines.get(0)).getAsJsonObject();
        assertEquals(1, game1.get("game").getAsInt());
        assertEquals("row0", game1.get("black").getAsString());
        assertEquals("row1", game1.get("white").getAsString());
        assertEquals("BLACK_WIN", game1.get("result").getAsString());
        assertEquals("row0", game1.get("winner").getAsString());
        assertEquals("B[00];W[10];B[01];W[11];B[02];W[12];B[03];W[13];B[04]", game1.get("sgf").getAsString());

        final JsonObject game2 = JsonParser.parseString(lines.get(1)).getAsJsonObject();
        assertEquals(2, game2.get("game").getAsInt());
        assertEquals("row1", game2.get("black").getAsString());
        assertEquals("row0", game2.get("white").getAsString());
        assertEquals("BLACK_WIN", game2.get("result").getAsString());
        assertEquals("row1", game2.get("winner").getAsString());
        assertEquals("B[10];W[00];B[11];W[01];B[12];W[02];B[13];W[03];B[14]", game2.get("sgf").getAsString());
    }

    @Test
    public void exitsZeroAndContinuesOnAgentFailureAcrossTournamentGames() throws Exception {
        final Path config = writeProperties("fail.properties",
                "agent.bad.cmd=" + FakeAgentMain.propertiesCommand("invalid-move") + "\n"
                        + "agent.good.cmd=" + FakeAgentMain.propertiesCommand("play-row", "1") + "\n");
        final Path logOut = tempFolder.getRoot().toPath().resolve("fail.jsonl");

        final RunResult result = invoke(
                "-player", config.toString(),
                "--games", "2",
                "--black", "bad",
                "--white", "good",
                "--timeout-ms", "10000",
                "--log-out", logOut.toString());

        assertEquals("stderr: " + result.stderr(), 0, result.exitCode());
        final List<String> lines = Files.readAllLines(logOut, StandardCharsets.UTF_8);
        assertEquals(2, lines.size());
        for (int i = 0; i < 2; i++) {
            final JsonObject row = JsonParser.parseString(lines.get(i)).getAsJsonObject();
            assertEquals(i + 1, row.get("game").getAsInt());
            assertEquals("AGENT_FAILURE", row.get("result").getAsString());
            assertEquals("good", row.get("winner").getAsString());
            assertEquals("", row.get("sgf").getAsString());
        }
    }

    @Test
    public void enforcesTimeoutMsAndExitsZeroOnAgentFailure() throws Exception {
        final Path config = writeProperties("timeout.properties",
                "agent.slow.cmd=" + FakeAgentMain.propertiesCommand("sleep-then-move", "10000") + "\n"
                        + "agent.good.cmd=" + FakeAgentMain.propertiesCommand("play-row", "1") + "\n");
        final Path logOut = tempFolder.getRoot().toPath().resolve("timeout.jsonl");

        final long startNanos = System.nanoTime();
        final RunResult result = invoke(
                "-player", config.toString(),
                "--games", "1",
                "--black", "slow",
                "--white", "good",
                "--timeout-ms", "200",
                "--log-out", logOut.toString());
        final long elapsedMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNanos);

        assertEquals(0, result.exitCode());
        assertTrue("Expected timeout to abort promptly, took " + elapsedMs + "ms", elapsedMs < 5000);
        final JsonObject row = JsonParser.parseString(Files.readString(logOut, StandardCharsets.UTF_8).trim())
                .getAsJsonObject();
        assertEquals("AGENT_FAILURE", row.get("result").getAsString());
        assertEquals("good", row.get("winner").getAsString());
    }

    @Test
    public void legacyLoopModeExitsZeroOnAgentFailureInsteadOfHanging() throws Exception {
        final Path config = writeProperties("legacy-fail.properties",
                "agent.alphabeta.cmd=" + FakeAgentMain.propertiesCommand("invalid-move") + "\n"
                        + "agent.alphazero.cmd=" + FakeAgentMain.propertiesCommand("play-row", "1") + "\n");

        final RunResult result = invoke("-player", config.toString());
        assertEquals(0, result.exitCode());
        assertTrue(result.stdout().contains("Alpha-Beta Search"));
    }

    @Test
    public void rejectsInvalidCliArguments() throws Exception {
        final Path config = writeProperties("valid.properties",
                "agent.a.cmd=" + FakeAgentMain.propertiesCommand("play-row", "0") + "\n");

        assertEquals(2, invoke().exitCode());
        assertEquals(2, invoke("-player", config.toString(), "--games", "0").exitCode());
        assertEquals(2, invoke("-player", config.toString(), "--timeout-ms", "0").exitCode());
        assertEquals(2, invoke("-player", config.toString(), "--black", "human").exitCode());
        assertEquals(2, invoke("-player", config.toString(), "--white", "missing").exitCode());
    }

}
