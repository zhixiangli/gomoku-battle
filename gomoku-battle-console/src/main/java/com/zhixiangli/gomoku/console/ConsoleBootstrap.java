package com.zhixiangli.gomoku.console;

import ch.qos.logback.classic.ClassicConstants;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.joran.JoranConfigurator;
import ch.qos.logback.core.joran.spi.JoranException;
import ch.qos.logback.core.util.StatusPrinter2;
import com.zhixiangli.gomoku.console.common.PlayerProperties;
import com.zhixiangli.gomoku.core.chessboard.ChessState;
import com.zhixiangli.gomoku.core.service.ChessboardService;
import javafx.beans.value.ChangeListener;
import org.apache.commons.cli.CommandLine;
import org.apache.commons.cli.DefaultParser;
import org.apache.commons.cli.Options;
import org.apache.commons.cli.ParseException;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.net.URL;
import java.util.concurrent.CountDownLatch;

/**
 * @author zhixiangli
 */
public class ConsoleBootstrap extends ConsoleMaster {

    // Distinct from logback.xml so dependent fat JARs (dashboard, alphabetasearch) keep their own config.
    static final String LOGBACK_CONFIG_RESOURCE = "/logback-console.xml";

    private final ChessboardService chessboardService = ChessboardService.getInstance();

    public ConsoleBootstrap(final String playProperties) throws IOException {
        super(playProperties);
    }

    public void startLoop() throws InterruptedException {
        final ChangeListener<ChessState> restartListener = (observable, oldValue, newValue) -> {
            if ((newValue == ChessState.GAME_DRAW) || (newValue == ChessState.WHITE_WIN)
                    || (newValue == ChessState.BLACK_WIN)) {
                chessboardService.restart();
            }
        };
        chessboardService.addChessStateChangeListener(restartListener);
        try {
            chessboardService.restart();
            new CountDownLatch(1).await();
        } finally {
            chessboardService.removeChessStateChangeListener(restartListener);
        }
    }

    public static Options createOptions() {
        final Options options = new Options();
        options.addOption(org.apache.commons.cli.Option.builder(PlayerProperties.PLAYER_CONF)
                .hasArg()
                .required()
                .desc("player properties path")
                .build());
        return options;
    }

    static void configureLogging() {
        if (StringUtils.isNotBlank(System.getProperty(ClassicConstants.CONFIG_FILE_PROPERTY))) {
            return;
        }
        final URL configUrl = ConsoleBootstrap.class.getResource(LOGBACK_CONFIG_RESOURCE);
        if ((configUrl == null) || !(LoggerFactory.getILoggerFactory() instanceof LoggerContext context)) {
            return;
        }
        configureLogging(context, configUrl);
    }

    static void configureLogging(final LoggerContext context, final URL configUrl) {
        final JoranConfigurator configurator = new JoranConfigurator();
        configurator.setContext(context);
        context.reset();
        try {
            configurator.doConfigure(configUrl);
        } catch (final JoranException e) {
            new StatusPrinter2().printInCaseOfErrorsOrWarnings(context);
        }
    }

    public static void main(final String[] args) throws ParseException, IOException, InterruptedException {
        final CommandLine cmd = new DefaultParser().parse(createOptions(), args);
        configureLogging();
        try (ConsoleBootstrap bootstrap = new ConsoleBootstrap(cmd.getOptionValue(PlayerProperties.PLAYER_CONF))) {
            bootstrap.startLoop();
        }
    }

}
