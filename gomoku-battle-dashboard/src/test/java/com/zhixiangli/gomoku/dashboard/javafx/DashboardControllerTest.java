package com.zhixiangli.gomoku.dashboard.javafx;

import com.zhixiangli.gomoku.core.chessboard.ChessState;
import org.junit.Test;

import java.util.EnumMap;
import java.util.Map;

import static org.junit.Assert.assertEquals;

public class DashboardControllerTest {

    @Test
    public void getAnnouncementTextCoversEveryChessState() {
        final Map<ChessState, String> expected = new EnumMap<>(ChessState.class);
        expected.put(ChessState.GAME_READY, "Click board or NEW GAME to start");
        expected.put(ChessState.GAME_ON, "Game in progress");
        expected.put(ChessState.BLACK_WIN, "Black wins");
        expected.put(ChessState.WHITE_WIN, "White wins");
        expected.put(ChessState.GAME_DRAW, "Draw");
        expected.put(ChessState.AGENT_FAILURE, "Agent failed — check log for details");

        assertEquals(ChessState.values().length, expected.size());
        for (final ChessState state : ChessState.values()) {
            assertEquals(expected.get(state), DashboardController.getAnnouncementText(state));
        }
    }

}
