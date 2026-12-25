package com.zhixiangli.gomoku.console;

import com.zhixiangli.gomoku.console.common.PlayerProperties.AgentSpec;
import com.zhixiangli.gomoku.core.chessboard.ChessState;
import com.zhixiangli.gomoku.core.chessboard.ChessType;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Tracks per-agent tournament counts and sequential Elo ratings (initial 1500, K=32).
 */
public final class TournamentScoreboard {

    public static final double INITIAL_ELO = 1500.0;

    public static final double K_FACTOR = 32.0;

    private final Map<String, MutableStats> statsById = new LinkedHashMap<>();

    public void register(final AgentSpec agent) {
        statsById.computeIfAbsent(agent.id(), id -> new MutableStats(id, agent.name()));
    }

    /**
     * Records one completed game and returns the winning agent id (or empty string on draw / unknown failure).
     */
    public String record(final AgentSpec black, final AgentSpec white,
                         final ChessState result, final ChessType failedSide) {
        register(black);
        register(white);
        final MutableStats blackStats = statsById.get(black.id());
        final MutableStats whiteStats = statsById.get(white.id());

        final String winnerId;
        final Double blackScore;
        switch (result) {
            case BLACK_WIN -> {
                blackStats.wins++;
                whiteStats.losses++;
                winnerId = black.id();
                blackScore = 1.0;
            }
            case WHITE_WIN -> {
                whiteStats.wins++;
                blackStats.losses++;
                winnerId = white.id();
                blackScore = 0.0;
            }
            case GAME_DRAW -> {
                blackStats.draws++;
                whiteStats.draws++;
                winnerId = "";
                blackScore = 0.5;
            }
            case AGENT_FAILURE -> {
                if (failedSide == ChessType.BLACK) {
                    blackStats.failures++;
                    blackStats.losses++;
                    whiteStats.wins++;
                    winnerId = white.id();
                    blackScore = 0.0;
                } else if (failedSide == ChessType.WHITE) {
                    whiteStats.failures++;
                    whiteStats.losses++;
                    blackStats.wins++;
                    winnerId = black.id();
                    blackScore = 1.0;
                } else {
                    winnerId = "";
                    blackScore = null;
                }
            }
            default -> throw new IllegalArgumentException("Unexpected terminal game state: " + result);
        }

        if ((blackScore != null) && !black.id().equals(white.id())) {
            final double expectedBlack = 1.0 / (1.0 + Math.pow(10.0, (whiteStats.elo - blackStats.elo) / 400.0));
            final double delta = K_FACTOR * (blackScore - expectedBlack);
            blackStats.elo += delta;
            whiteStats.elo -= delta;
        }
        return winnerId;
    }

    public AgentStats getStats(final String agentId) {
        final MutableStats stats = statsById.get(agentId);
        if (stats == null) {
            throw new IllegalArgumentException("No stats recorded for agent: " + agentId);
        }
        return stats.snapshot();
    }

    public String toMarkdown() {
        final List<AgentStats> ranked = statsById.values().stream()
                .map(MutableStats::snapshot)
                .sorted(Comparator.comparingDouble(AgentStats::elo).reversed()
                        .thenComparing(Comparator.comparingInt(AgentStats::wins).reversed())
                        .thenComparing(AgentStats::id))
                .toList();

        final StringBuilder sb = new StringBuilder();
        sb.append("| Agent | Wins | Losses | Draws | Failures | Elo |\n");
        sb.append("| --- | ---: | ---: | ---: | ---: | ---: |\n");
        for (final AgentStats stats : ranked) {
            final String label = stats.name().equals(stats.id())
                    ? stats.id()
                    : stats.name() + " (`" + stats.id() + "`)";
            sb.append(String.format(Locale.ROOT, "| %s | %d | %d | %d | %d | %.1f |\n",
                    label, stats.wins(), stats.losses(), stats.draws(), stats.failures(), stats.elo()));
        }
        return sb.toString();
    }

    private static final class MutableStats {
        private final String id;
        private final String name;
        private int wins;
        private int losses;
        private int draws;
        private int failures;
        private double elo = INITIAL_ELO;

        private MutableStats(final String id, final String name) {
            this.id = id;
            this.name = name;
        }

        private AgentStats snapshot() {
            return new AgentStats(id, name, wins, losses, draws, failures, elo);
        }
    }

    public record AgentStats(String id, String name, int wins, int losses, int draws, int failures, double elo) {
    }

}
