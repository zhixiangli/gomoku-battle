package com.zhixiangli.gomoku.console;

import com.zhixiangli.gomoku.console.common.PlayerProperties.AgentSpec;
import com.zhixiangli.gomoku.core.chessboard.ChessState;
import com.zhixiangli.gomoku.core.chessboard.ChessType;
import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

public class TournamentScoreboardTest {

    private static final AgentSpec ALPHA = new AgentSpec("alpha", "Alpha Bot", "cmd-a");
    private static final AgentSpec BETA = new AgentSpec("beta", "Beta Bot", "cmd-b");
    private static final AgentSpec PLAIN = new AgentSpec("plain", "plain", "cmd-p");

    @Test
    public void recordsWinDrawAndForfeitWithEloUpdates() {
        final TournamentScoreboard board = new TournamentScoreboard();
        board.register(ALPHA);
        board.register(BETA);

        // Game 1: Alpha beats Beta (equal Elo -> +16 / -16)
        assertEquals("alpha", board.record(ALPHA, BETA, ChessState.BLACK_WIN, ChessType.EMPTY));
        assertEquals(1516.0, board.getStats("alpha").elo(), 0.01);
        assertEquals(1484.0, board.getStats("beta").elo(), 0.01);

        // Game 2: Draw
        assertEquals("", board.record(ALPHA, BETA, ChessState.GAME_DRAW, ChessType.EMPTY));
        assertEquals(1, board.getStats("alpha").draws());
        assertEquals(1, board.getStats("beta").draws());

        // Game 3: Alpha fails as White -> Beta wins by forfeit
        assertEquals("beta", board.record(BETA, ALPHA, ChessState.AGENT_FAILURE, ChessType.WHITE));
        assertEquals(1, board.getStats("alpha").wins());
        assertEquals(1, board.getStats("alpha").losses());
        assertEquals(1, board.getStats("alpha").failures());
        assertEquals(1, board.getStats("beta").wins());
        assertEquals(1, board.getStats("beta").losses());
        assertEquals(0, board.getStats("beta").failures());
    }

    @Test
    public void mirrorMatchLeavesEloUnchanged() {
        final TournamentScoreboard board = new TournamentScoreboard();
        board.register(PLAIN);

        assertEquals("plain", board.record(PLAIN, PLAIN, ChessState.BLACK_WIN, ChessType.EMPTY));
        assertEquals(1500.0, board.getStats("plain").elo(), 0.001);
        assertEquals(1, board.getStats("plain").wins());
        assertEquals(1, board.getStats("plain").losses());
    }

    @Test
    public void markdownSortsByEloDescendingAndFormatsTable() {
        final TournamentScoreboard board = new TournamentScoreboard();
        board.register(ALPHA);
        board.register(BETA);
        board.record(ALPHA, BETA, ChessState.WHITE_WIN, ChessType.EMPTY);

        final String md = board.toMarkdown();
        assertTrue(md.contains("| Agent | Wins | Losses | Draws | Failures | Elo |"));
        assertTrue(md.indexOf("Beta Bot (`beta`)") < md.indexOf("Alpha Bot (`alpha`)"));
        assertTrue(md.contains("1516.0"));
        assertTrue(md.contains("1484.0"));
    }

}
