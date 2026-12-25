package com.zhixiangli.gomoku.console.common;

import com.zhixiangli.gomoku.core.chessboard.ChessType;
import org.apache.commons.configuration2.PropertiesConfiguration;
import org.apache.commons.configuration2.builder.fluent.Configurations;
import org.apache.commons.configuration2.ex.ConfigurationException;
import org.apache.commons.lang3.StringUtils;

import java.io.File;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Loads named agent definitions from a battle properties file and tracks active side assignments.
 *
 * @author zhixiangli
 */
public class PlayerProperties {

    public static final String PLAYER_CONF = "player";

    public static final String HUMAN_ID = "human";

    public static final String ALPHABETA_ID = "alphabeta";

    public static final String ALPHAZERO_ID = "alphazero";

    public static final AgentSpec HUMAN = new AgentSpec(HUMAN_ID, "Human", StringUtils.EMPTY);

    private static final Map<String, String> DEFAULT_NAMES = Map.of(
            ALPHABETA_ID, "Alpha-Beta Search",
            ALPHAZERO_ID, "AlphaZero"
    );

    private static final Pattern AGENT_KEY_PATTERN = Pattern.compile("^agent\\.([a-zA-Z0-9_-]+)\\.(cmd|name)$");

    private static PlayerConfiguration configuration;

    private static AgentSpec blackPlayer = HUMAN;

    private static AgentSpec whitePlayer = HUMAN;

    private PlayerProperties() {
    }

    public static synchronized void parse(final String configPath) {
        if (StringUtils.isBlank(configPath)) {
            throw new IllegalArgumentException("Player configuration path is required");
        }
        final File configFile = new File(configPath);
        if (!configFile.isFile()) {
            throw new IllegalArgumentException("Player configuration file does not exist: " + configPath);
        }
        try {
            final PropertiesConfiguration playerConfig = new Configurations().properties(configFile);
            final Map<String, RawAgent> rawAgents = new LinkedHashMap<>();
            final Iterator<String> keys = playerConfig.getKeys();
            while (keys.hasNext()) {
                final String key = keys.next();
                final Matcher matcher = AGENT_KEY_PATTERN.matcher(key);
                if (!matcher.matches()) {
                    continue;
                }
                final String id = matcher.group(1);
                if (HUMAN_ID.equalsIgnoreCase(id)) {
                    throw new IllegalArgumentException("Agent id 'human' is reserved");
                }
                final String field = matcher.group(2);
                final String value = StringUtils.trimToNull(playerConfig.getString(key));
                final RawAgent raw = rawAgents.computeIfAbsent(id, ignored -> new RawAgent());
                if ("cmd".equals(field)) {
                    raw.command = value;
                } else {
                    raw.name = value;
                }
            }

            final List<AgentSpec> agents = new ArrayList<>(rawAgents.size());
            for (final Map.Entry<String, RawAgent> entry : rawAgents.entrySet()) {
                final String id = entry.getKey();
                final RawAgent raw = entry.getValue();
                if (raw.command == null) {
                    throw new IllegalArgumentException("Missing required property: agent." + id + ".cmd");
                }
                final String name = (raw.name != null)
                        ? raw.name
                        : DEFAULT_NAMES.getOrDefault(id.toLowerCase(Locale.ROOT), id);
                agents.add(new AgentSpec(id, name, raw.command));
            }

            final List<AgentSpec> immutableAgents = List.copyOf(agents);
            configuration = new PlayerConfiguration(immutableAgents);
            blackPlayer = HUMAN;
            whitePlayer = defaultWhitePlayer(immutableAgents);
        } catch (final ConfigurationException e) {
            throw new IllegalArgumentException("Unable to load player configuration: " + configPath, e);
        }
    }

    private static AgentSpec defaultWhitePlayer(final List<AgentSpec> agents) {
        return agents.stream()
                .filter(agent -> ALPHABETA_ID.equalsIgnoreCase(agent.id()))
                .findFirst()
                .orElseGet(() -> agents.isEmpty() ? HUMAN : agents.get(0));
    }

    public static synchronized List<AgentSpec> getAvailablePlayers() {
        ensureLoaded();
        final List<AgentSpec> players = new ArrayList<>(configuration.agents().size() + 1);
        players.add(HUMAN);
        players.addAll(configuration.agents());
        return List.copyOf(players);
    }

    public static synchronized List<AgentSpec> getConfiguredAgents() {
        ensureLoaded();
        return configuration.agents();
    }

    public static synchronized Optional<AgentSpec> findPlayer(final String idOrName) {
        ensureLoaded();
        final String query = StringUtils.trimToNull(idOrName);
        if (query == null) {
            return Optional.empty();
        }
        final List<AgentSpec> players = getAvailablePlayers();
        for (final AgentSpec player : players) {
            if (player.id().equalsIgnoreCase(query)) {
                return Optional.of(player);
            }
        }
        for (final AgentSpec player : players) {
            if (player.name().equalsIgnoreCase(query)) {
                return Optional.of(player);
            }
        }
        return Optional.empty();
    }

    public static synchronized AgentSpec requireAgent(final String idOrName) {
        ensureLoaded();
        final AgentSpec player = findPlayer(idOrName).orElseThrow(() -> {
            final String available = configuration.agents().stream()
                    .map(AgentSpec::id)
                    .collect(Collectors.joining(", "));
            return new IllegalArgumentException("Unknown agent '" + idOrName + "'. Available agents: "
                    + (available.isEmpty() ? "(none)" : available));
        });
        if (player.isHuman()) {
            throw new IllegalArgumentException("Agent '" + idOrName + "' is human and cannot run in headless mode");
        }
        return player;
    }

    public static synchronized void setPlayer(final ChessType chessType, final AgentSpec player) {
        final AgentSpec newPlayer = (player == null) ? HUMAN : player;
        if (chessType == ChessType.BLACK) {
            blackPlayer = newPlayer;
        } else if (chessType == ChessType.WHITE) {
            whitePlayer = newPlayer;
        }
    }

    public static synchronized AgentSpec getPlayer(final ChessType chessType) {
        if (chessType == ChessType.BLACK) {
            return blackPlayer;
        }
        if (chessType == ChessType.WHITE) {
            return whitePlayer;
        }
        return HUMAN;
    }

    public static synchronized String getPlayerAlias(final ChessType chessType) {
        return getPlayer(chessType).name();
    }

    public static synchronized String getPlayerCommand(final ChessType chessType) {
        ensureLoaded();
        return getPlayer(chessType).command();
    }

    private static void ensureLoaded() {
        if (configuration == null) {
            throw new IllegalStateException("Player configuration has not been loaded");
        }
    }

    private static final class RawAgent {
        private String name;
        private String command;
    }

    private record PlayerConfiguration(List<AgentSpec> agents) {
    }

    public record AgentSpec(String id, String name, String command) {

        public AgentSpec {
            command = StringUtils.trimToEmpty(command);
        }

        public boolean isHuman() {
            return command.isEmpty();
        }

        @Override
        public String toString() {
            return name;
        }
    }

}
