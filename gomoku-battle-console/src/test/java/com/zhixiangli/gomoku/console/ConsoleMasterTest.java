package com.zhixiangli.gomoku.console;

import com.zhixiangli.gomoku.console.common.ConsoleProcess;
import com.zhixiangli.gomoku.console.common.FakeAgentMain;
import com.zhixiangli.gomoku.console.common.PlayerProperties;
import com.zhixiangli.gomoku.core.chessboard.ChessState;
import com.zhixiangli.gomoku.core.chessboard.ChessType;
import com.zhixiangli.gomoku.core.service.ChessboardService;
import org.junit.Test;

import java.nio.file.Path;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class ConsoleMasterTest {

    private String resourcePath(final String name) throws Exception {
        return Path.of(getClass().getClassLoader().getResource(name).toURI()).toString();
    }

    @Test
    public void closeStopsAgentsAndDetachesTheGameListener() throws Exception {
        final ChessboardService chessboardService = ChessboardService.getInstance();
        final CountDownLatch processCreated = new CountDownLatch(1);
        final AtomicInteger processCount = new AtomicInteger();
        final AtomicReference<ConsoleProcess> processReference = new AtomicReference<>();
        final String configPath = resourcePath("ai_player.properties");

        final ConsoleMaster master = new ConsoleMaster(configPath, chessboardService, command -> {
            processCount.incrementAndGet();
            final ConsoleProcess process = new ConsoleProcess(FakeAgentMain.command("sleep", "10000"),
                    Duration.ofSeconds(10));
            processReference.set(process);
            processCreated.countDown();
            return process;
        });
        try {
            PlayerProperties.setPlayer(ChessType.BLACK, PlayerProperties.requireAgent("alphabeta"));
            chessboardService.restart();
            assertTrue("Expected the black agent to be started", processCreated.await(5, TimeUnit.SECONDS));

            final ConsoleProcess process = processReference.get();
            assertTrue(process.isAlive());

            master.close();
            assertFalse(process.isAlive());

            chessboardService.restart();
            assertEquals(1, processCount.get());
        } finally {
            master.close();
        }
    }

    @Test
    public void invalidAgentResponseFailsTheCurrentGame() throws Exception {
        final ChessboardService chessboardService = ChessboardService.getInstance();
        final String configPath = resourcePath("ai_player.properties");

        try (ConsoleMaster master = new ConsoleMaster(configPath, chessboardService, command ->
                new ConsoleProcess(FakeAgentMain.command("invalid-move"), Duration.ofSeconds(10)))) {
            PlayerProperties.setPlayer(ChessType.BLACK, PlayerProperties.requireAgent("alphabeta"));
            chessboardService.restart();

            final long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
            while ((chessboardService.getChessState() != ChessState.AGENT_FAILURE)
                    && (System.nanoTime() < deadline)) {
                Thread.sleep(10);
            }

            assertEquals(ChessState.AGENT_FAILURE, chessboardService.getChessState());
        }
    }

}
