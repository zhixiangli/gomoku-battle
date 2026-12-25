package com.zhixiangli.gomoku.console.common;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.AppenderBase;
import org.junit.Test;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

public class ConsoleProcessTest {

    private static final Duration NORMAL_TIMEOUT = Duration.ofSeconds(10);

    @Test
    public void buildShellCommandUsesShExecOnUnix() {
        assertEquals(List.of("sh", "-c", "exec python3 bot.py"),
                ConsoleProcess.buildShellCommand("python3 bot.py", "Linux"));
        assertEquals(List.of("sh", "-c", "exec python3 bot.py"),
                ConsoleProcess.buildShellCommand("python3 bot.py", "Mac OS X"));
    }

    @Test
    public void buildShellCommandUsesCmdOnWindows() {
        assertEquals(List.of("cmd.exe", "/c", "python bot.py"),
                ConsoleProcess.buildShellCommand("python bot.py", "Windows 11"));
        assertEquals(List.of("cmd.exe", "/c", "python bot.py"),
                ConsoleProcess.buildShellCommand("python bot.py", "Windows Server 2022"));
    }

    @Test
    public void buildShellCommandRejectsBlankCommand() {
        try {
            ConsoleProcess.buildShellCommand("   ", "Linux");
            fail("Expected blank command to be rejected");
        } catch (final IllegalArgumentException expected) {
            assertTrue(expected.getMessage().contains("required"));
        }
    }

    @Test
    public void receiveRejectsAgentEof() throws Exception {
        try (ConsoleProcess process = new ConsoleProcess(FakeAgentMain.command("exit"), NORMAL_TIMEOUT)) {
            assertReceiveFails(process, "exited without a response");
        }
    }

    @Test
    public void receiveTimesOutForUnresponsiveAgent() throws Exception {
        try (ConsoleProcess process = new ConsoleProcess(FakeAgentMain.command("sleep", "5000"),
                Duration.ofMillis(200))) {
            assertReceiveFails(process, "did not respond within");
        }
    }

    @Test
    public void stringCommandConstructorHonorsCustomTimeout() throws Exception {
        final String command = FakeAgentMain.shellCommand("sleep", "5000");
        try (ConsoleProcess process = new ConsoleProcess(command, Duration.ofMillis(200))) {
            assertReceiveFails(process, "did not respond within");
        }
    }

    @Test
    public void stderrIsDrainedWhileWaitingForResponse() throws Exception {
        try (ConsoleProcess process = new ConsoleProcess(FakeAgentMain.command("stderr-flood"), NORMAL_TIMEOUT)) {
            assertEquals("response", process.receive());
        }
    }

    @Test
    public void stderrIsLoggedAtWarn() throws Exception {
        final Logger logger = (Logger) LoggerFactory.getLogger(ConsoleProcess.class);
        final CountDownLatch logged = new CountDownLatch(1);
        final AtomicReference<ILoggingEvent> eventRef = new AtomicReference<>();
        final AppenderBase<ILoggingEvent> appender = new AppenderBase<>() {
            @Override
            protected void append(final ILoggingEvent event) {
                if ("agent stderr: boom".equals(event.getFormattedMessage())) {
                    eventRef.set(event);
                    logged.countDown();
                }
            }
        };
        appender.start();
        logger.addAppender(appender);
        try (ConsoleProcess process = new ConsoleProcess(FakeAgentMain.command("stderr-warn"), NORMAL_TIMEOUT)) {
            assertEquals("ready", process.receive());
            assertTrue("Expected agent stderr to be logged at WARN", logged.await(2, TimeUnit.SECONDS));
            assertEquals(Level.WARN, eventRef.get().getLevel());
        } finally {
            logger.detachAppender(appender);
            appender.stop();
        }
    }

    @Test
    public void closeUnblocksAnInFlightReceive() throws Exception {
        final ExecutorService receiver = Executors.newSingleThreadExecutor();
        final ConsoleProcess process = new ConsoleProcess(FakeAgentMain.command("sleep", "10000"), NORMAL_TIMEOUT);
        try {
            final Future<String> response = receiver.submit(process::receive);
            Thread.sleep(100);

            final long closeStarted = System.nanoTime();
            process.close();
            final long closeMillis = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - closeStarted);

            assertTrue("Closing should promptly interrupt receive (took " + closeMillis + "ms)", closeMillis < 3000);
            try {
                response.get(2, TimeUnit.SECONDS);
                fail("Expected the pending receive to fail when the process closes");
            } catch (final ExecutionException expected) {
                assertTrue(expected.getCause() instanceof IOException);
            }
        } finally {
            process.close();
            receiver.shutdownNow();
        }
    }

    private void assertReceiveFails(final ConsoleProcess process, final String expectedMessage) throws Exception {
        try {
            process.receive();
            fail("Expected agent receive to fail");
        } catch (final IOException expected) {
            assertTrue("Unexpected message: " + expected.getMessage(),
                    expected.getMessage().contains(expectedMessage));
        }
    }

}
