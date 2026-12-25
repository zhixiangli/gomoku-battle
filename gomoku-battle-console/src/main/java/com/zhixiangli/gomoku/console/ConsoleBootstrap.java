package com.zhixiangli.gomoku.console;

import ch.qos.logback.classic.ClassicConstants;
import ch.qos.logback.classic.LoggerContext;
import ch.qos.logback.classic.joran.JoranConfigurator;
import ch.qos.logback.core.joran.spi.JoranException;
import ch.qos.logback.core.util.StatusPrinter2;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.zhixiangli.gomoku.console.common.ConsoleProcess;
import com.zhixiangli.gomoku.console.common.PlayerProperties;
import com.zhixiangli.gomoku.console.common.PlayerProperties.AgentSpec;
import com.zhixiangli.gomoku.core.chessboard.ChessState;
import com.zhixiangli.gomoku.core.chessboard.ChessType;
import com.zhixiangli.gomoku.core.common.GomokuFormatter;
import com.zhixiangli.gomoku.core.service.ChessboardService;
import com.zhixiangli.gomoku.core.service.ChessboardService.GameSnapshot;
import org.apache.commons.cli.CommandLine;
import org.apache.commons.cli.DefaultParser;
import org.apache.commons.cli.Option;
import org.apache.commons.cli.Options;
import org.apache.commons.cli.ParseException;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.LoggerFactory;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.PrintStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.function.Consumer;

/**
 * Headless arena and tournament CLI entry point.
 *
 * @author zhixiangli
 */
public class ConsoleBootstrap extends ConsoleMaster {

    // Distinct from logback.xml so dependent fat JARs (dashboard, alphabetasearch) keep their own config.
    static final String LOGBACK_CONFIG_RESOURCE = "/logback-console.xml";

    private static final String OPT_GAMES = "games";
    private static final String OPT_BLACK = "black";
    private static final String OPT_WHITE = "white";
    private static final String OPT_SWAP_SIDES = "swap-sides";
    private static final String OPT_TIMEOUT_MS = "timeout-ms";
    private static final String OPT_LOG_OUT = "log-out";

    private static final Gson JSONL_GSON = new GsonBuilder().disableHtmlEscaping().create();

    private final ChessboardService chessboardService = ChessboardService.getInstance();

    public ConsoleBootstrap(final String playProperties) throws IOException {
        super(playProperties);
    }

    public ConsoleBootstrap(final String playProperties, final Duration responseTimeout) throws IOException {
        super(playProperties, responseTimeout);
    }

    public void startLoop() throws InterruptedException {
        try {
            final AgentSpec black = resolveDefaultBlack();
            final AgentSpec white = resolveDefaultWhite(black);
            runTournament(null, black, white, false, null, System.out);
        } catch (final IOException e) {
            throw new IllegalStateException("Unexpected I/O failure while running headless loop", e);
        }
    }

    public TournamentScoreboard runTournament(final Integer maxGames, final AgentSpec initialBlack,
                                              final AgentSpec initialWhite, final boolean swapSides,
                                              final Path logOut, final PrintStream out)
            throws IOException, InterruptedException {
        final TournamentScoreboard scoreboard = new TournamentScoreboard();
        scoreboard.register(initialBlack);
        scoreboard.register(initialWhite);

        BufferedWriter logWriter = null;
        if (logOut != null) {
            final Path parent = logOut.toAbsolutePath().getParent();
            if (parent != null) {
                Files.createDirectories(parent);
            }
            logWriter = Files.newBufferedWriter(logOut, StandardCharsets.UTF_8);
        }

        try {
            int gameNumber = 1;
            while ((maxGames == null) || (gameNumber <= maxGames)) {
                final boolean swapped = swapSides && ((gameNumber % 2) == 0);
                final AgentSpec black = swapped ? initialWhite : initialBlack;
                final AgentSpec white = swapped ? initialBlack : initialWhite;

                final TerminalOutcome outcome = playSingleGame(black, white);
                final String winner = scoreboard.record(black, white, outcome.state(), outcome.failedSide());
                if (logWriter != null) {
                    final GameRecord record = new GameRecord(
                            gameNumber,
                            black.id(),
                            white.id(),
                            outcome.state().name(),
                            winner,
                            outcome.sgf());
                    logWriter.write(JSONL_GSON.toJson(record));
                    logWriter.newLine();
                    logWriter.flush();
                }
                if ((maxGames == null) && (outcome.state() == ChessState.AGENT_FAILURE)) {
                    break;
                }
                gameNumber++;
            }
        } finally {
            resetProcesses();
            if (logWriter != null) {
                logWriter.close();
            }
        }

        out.print(scoreboard.toMarkdown());
        out.flush();
        return scoreboard;
    }

    private TerminalOutcome playSingleGame(final AgentSpec black, final AgentSpec white) throws InterruptedException {
        final BlockingQueue<TerminalOutcome> outcomeQueue = new LinkedBlockingQueue<>(1);
        final long previousGameId = chessboardService.snapshot().gameId();
        final Consumer<ChessState> listener = newState -> {
            if (!isTerminalState(newState)) {
                return;
            }
            final GameSnapshot snapshot = chessboardService.snapshot();
            if (snapshot.gameId() > previousGameId) {
                outcomeQueue.offer(new TerminalOutcome(
                        newState,
                        chessboardService.getFailedChessType(),
                        GomokuFormatter.toSGF(snapshot.history())));
            }
        };

        resetProcesses();
        PlayerProperties.setPlayer(ChessType.BLACK, black);
        PlayerProperties.setPlayer(ChessType.WHITE, white);
        chessboardService.addChessStateChangeListener(listener);
        try {
            chessboardService.restart();
            return outcomeQueue.take();
        } finally {
            chessboardService.removeChessStateChangeListener(listener);
        }
    }

    private static boolean isTerminalState(final ChessState state) {
        return (state == ChessState.BLACK_WIN)
                || (state == ChessState.WHITE_WIN)
                || (state == ChessState.GAME_DRAW)
                || (state == ChessState.AGENT_FAILURE);
    }

    private static AgentSpec resolveDefaultBlack() {
        return PlayerProperties.findPlayer(PlayerProperties.ALPHABETA_ID)
                .filter(agent -> !agent.isHuman())
                .orElseGet(() -> {
                    final List<AgentSpec> agents = PlayerProperties.getConfiguredAgents();
                    if (agents.isEmpty()) {
                        throw new IllegalArgumentException("No AI agents configured for headless mode");
                    }
                    return agents.get(0);
                });
    }

    private static AgentSpec resolveDefaultWhite(final AgentSpec black) {
        return PlayerProperties.findPlayer(PlayerProperties.ALPHAZERO_ID)
                .filter(agent -> !agent.isHuman())
                .orElseGet(() -> PlayerProperties.getConfiguredAgents().stream()
                        .filter(agent -> !agent.id().equals(black.id()))
                        .findFirst()
                        .orElse(black));
    }

    public static Options createOptions() {
        final Options options = new Options();
        options.addOption(Option.builder(PlayerProperties.PLAYER_CONF)
                .hasArg()
                .required()
                .desc("player properties path")
                .build());
        options.addOption(Option.builder()
                .longOpt(OPT_GAMES)
                .hasArg()
                .argName("count")
                .desc("number of games to play (positive integer)")
                .build());
        options.addOption(Option.builder()
                .longOpt(OPT_BLACK)
                .hasArg()
                .argName("agent")
                .desc("agent id or name for Black (or odd games with --swap-sides)")
                .build());
        options.addOption(Option.builder()
                .longOpt(OPT_WHITE)
                .hasArg()
                .argName("agent")
                .desc("agent id or name for White (or odd games with --swap-sides)")
                .build());
        options.addOption(Option.builder()
                .longOpt(OPT_SWAP_SIDES)
                .desc("alternate Black and White sides each game")
                .build());
        options.addOption(Option.builder()
                .longOpt(OPT_TIMEOUT_MS)
                .hasArg()
                .argName("ms")
                .desc("per-move agent response timeout in milliseconds")
                .build());
        options.addOption(Option.builder()
                .longOpt(OPT_LOG_OUT)
                .hasArg()
                .argName("path")
                .desc("write one JSONL record per completed game to this path")
                .build());
        return options;
    }

    private static Integer parsePositiveInt(final CommandLine cmd, final String optionName) {
        if (!cmd.hasOption(optionName)) {
            return null;
        }
        final String raw = cmd.getOptionValue(optionName);
        try {
            final int value = Integer.parseInt(raw);
            if (value <= 0) {
                throw new IllegalArgumentException("--" + optionName + " must be positive, got: " + raw);
            }
            return value;
        } catch (final NumberFormatException e) {
            throw new IllegalArgumentException("--" + optionName + " must be a positive integer, got: " + raw, e);
        }
    }

    private static Duration parseTimeout(final CommandLine cmd) {
        if (!cmd.hasOption(OPT_TIMEOUT_MS)) {
            return ConsoleProcess.DEFAULT_RESPONSE_TIMEOUT;
        }
        final String raw = cmd.getOptionValue(OPT_TIMEOUT_MS);
        try {
            final long millis = Long.parseLong(raw);
            if (millis <= 0) {
                throw new IllegalArgumentException("--" + OPT_TIMEOUT_MS + " must be positive, got: " + raw);
            }
            return Duration.ofMillis(millis);
        } catch (final NumberFormatException e) {
            throw new IllegalArgumentException("--" + OPT_TIMEOUT_MS + " must be a positive integer, got: " + raw, e);
        }
    }

    static int run(final String[] args, final PrintStream out, final PrintStream err)
            throws IOException, InterruptedException {
        final Options options = createOptions();
        final CommandLine cmd;
        final Integer explicitGames;
        final Duration timeout;
        final Path logOut;
        final boolean swapSides;
        try {
            cmd = new DefaultParser().parse(options, args);
            explicitGames = parsePositiveInt(cmd, OPT_GAMES);
            timeout = parseTimeout(cmd);
            swapSides = cmd.hasOption(OPT_SWAP_SIDES);
            logOut = cmd.hasOption(OPT_LOG_OUT) ? Path.of(cmd.getOptionValue(OPT_LOG_OUT)) : null;
        } catch (final ParseException | IllegalArgumentException e) {
            err.println("Error: " + e.getMessage());
            err.println("Usage: gomoku-battle-console -player <path> [--games <count>] [--black <agent>] "
                    + "[--white <agent>] [--swap-sides] [--timeout-ms <ms>] [--log-out <path>]");
            return 2;
        }

        final boolean hasTournamentFlag = cmd.hasOption(OPT_BLACK)
                || cmd.hasOption(OPT_WHITE)
                || swapSides
                || (logOut != null);
        final Integer maxGames = (explicitGames != null) ? explicitGames : (hasTournamentFlag ? 1 : null);

        try (ConsoleBootstrap bootstrap = new ConsoleBootstrap(
                cmd.getOptionValue(PlayerProperties.PLAYER_CONF), timeout)) {
            final AgentSpec black = cmd.hasOption(OPT_BLACK)
                    ? PlayerProperties.requireAgent(cmd.getOptionValue(OPT_BLACK))
                    : resolveDefaultBlack();
            final AgentSpec white = cmd.hasOption(OPT_WHITE)
                    ? PlayerProperties.requireAgent(cmd.getOptionValue(OPT_WHITE))
                    : resolveDefaultWhite(black);
            bootstrap.runTournament(maxGames, black, white, swapSides, logOut, out);
            return 0;
        } catch (final IllegalArgumentException e) {
            err.println("Error: " + e.getMessage());
            return 2;
        }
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

    public static void main(final String[] args) throws IOException, InterruptedException {
        configureLogging();
        final int exitCode = run(args, System.out, System.err);
        if (exitCode != 0) {
            System.exit(exitCode);
        }
    }

    private record TerminalOutcome(ChessState state, ChessType failedSide, String sgf) {
    }

    public record GameRecord(int game, String black, String white, String result, String winner, String sgf) {
    }

}
