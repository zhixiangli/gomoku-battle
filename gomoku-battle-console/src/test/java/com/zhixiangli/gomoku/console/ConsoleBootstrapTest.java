package com.zhixiangli.gomoku.console;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.Appender;
import ch.qos.logback.core.ConsoleAppender;
import ch.qos.logback.core.FileAppender;
import org.apache.commons.cli.DefaultParser;
import org.apache.commons.cli.ParseException;
import org.junit.Test;

import java.net.URL;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

public class ConsoleBootstrapTest {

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
            assertTrue(root.getAppender("STDOUT") instanceof ConsoleAppender);
        } finally {
            context.stop();
        }
    }

}
