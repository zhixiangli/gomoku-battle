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

    @Test
    public void receiveRejectsAgentEof() throws Exception {
        try (ConsoleProcess process = new ConsoleProcess(List.of("sh", "-c", "exit 0"), Duration.ofSeconds(1))) {
            assertReceiveFails(process, "exited without a response");
        }
    }

    @Test
    public void receiveTimesOutForUnresponsiveAgent() throws Exception {
        try (ConsoleProcess process = new ConsoleProcess(List.of("sleep", "5"), Duration.ofMillis(100))) {
            assertReceiveFails(process, "did not respond within");
        }
    }

    @Test
    public void stderrIsDrainedWhileWaitingForResponse() throws Exception {
        final String command = "i=0; while [ $i -lt 1000 ]; do echo diagnostic >&2; i=$((i + 1)); done; echo response";
        try (ConsoleProcess process = new ConsoleProcess(List.of("sh", "-c", command), Duration.ofSeconds(1))) {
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
        try (ConsoleProcess process = new ConsoleProcess(
                List.of("sh", "-c", "echo boom >&2; echo ready"), Duration.ofSeconds(1))) {
            assertEquals("ready", process.receive());
            assertTrue("Expected agent stderr to be logged at WARN", logged.await(1, TimeUnit.SECONDS));
            assertEquals(Level.WARN, eventRef.get().getLevel());
        } finally {
            logger.detachAppender(appender);
            appender.stop();
        }
    }

    @Test
    public void closeUnblocksAnInFlightReceive() throws Exception {
        final ExecutorService receiver = Executors.newSingleThreadExecutor();
        final ConsoleProcess process = new ConsoleProcess(List.of("sleep", "10"), Duration.ofSeconds(5));
        try {
            final Future<String> response = receiver.submit(process::receive);
            Thread.sleep(50);

            final long closeStarted = System.nanoTime();
            process.close();
            final long closeMillis = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - closeStarted);

            assertTrue("Closing should promptly interrupt receive", closeMillis < 1000);
            try {
                response.get(1, TimeUnit.SECONDS);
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
            org.junit.Assert.assertTrue(expected.getMessage().contains(expectedMessage));
        }
    }

}
