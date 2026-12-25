package com.zhixiangli.gomoku.console.common;

import com.zhixiangli.gomoku.console.common.PlayerProperties.AgentSpec;
import com.zhixiangli.gomoku.core.chessboard.ChessType;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

public class PlayerPropertiesTest {

    @Rule
    public final TemporaryFolder tempFolder = new TemporaryFolder();

    private String writeConfig(final String name, final String content) throws Exception {
        final Path file = tempFolder.newFile(name).toPath();
        Files.writeString(file, content, StandardCharsets.UTF_8);
        return file.toString();
    }

    @Test
    public void defaultsToHumanVsAlphaBetaWhenAlphaBetaPresent() throws Exception {
        final String config = writeConfig("both.properties", """
                agent.alphabeta.cmd=echo alpha-beta
                agent.alphazero.cmd=echo alpha-zero
                """);
        PlayerProperties.parse(config);

        assertEquals(PlayerProperties.HUMAN, PlayerProperties.getPlayer(ChessType.BLACK));
        assertEquals("alphabeta", PlayerProperties.getPlayer(ChessType.WHITE).id());
        assertEquals("Human", PlayerProperties.getPlayerAlias(ChessType.BLACK));
        assertEquals("Alpha-Beta Search", PlayerProperties.getPlayerAlias(ChessType.WHITE));
        assertEquals("", PlayerProperties.getPlayerCommand(ChessType.BLACK));
        assertEquals("echo alpha-beta", PlayerProperties.getPlayerCommand(ChessType.WHITE));
    }

    @Test
    public void allowsOptionalAlphaZeroAndCustomNamedAgents() throws Exception {
        final String config = writeConfig("custom.properties", """
                agent.greedy.name=Greedy Bot
                agent.greedy.cmd=python3 examples/greedy_bot.py
                agent.random.cmd=python3 examples/random_bot.py
                """);
        PlayerProperties.parse(config);

        final List<AgentSpec> available = PlayerProperties.getAvailablePlayers();
        assertEquals(3, available.size());
        assertEquals("human", available.get(0).id());
        assertTrue(available.get(0).isHuman());
        assertEquals(new AgentSpec("greedy", "Greedy Bot", "python3 examples/greedy_bot.py"), available.get(1));
        assertFalse(available.get(1).isHuman());
        assertEquals(new AgentSpec("random", "random", "python3 examples/random_bot.py"), available.get(2));
        assertEquals("Greedy Bot", available.get(1).toString());

        // Without alphabeta, white defaults to first configured AI agent.
        assertEquals(PlayerProperties.HUMAN, PlayerProperties.getPlayer(ChessType.BLACK));
        assertEquals("greedy", PlayerProperties.getPlayer(ChessType.WHITE).id());
    }

    @Test
    public void allowsAlphaBetaOnlyConfig() throws Exception {
        final String config = writeConfig("ab-only.properties", "agent.alphabeta.cmd=echo alpha-beta\n");
        PlayerProperties.parse(config);

        assertEquals(2, PlayerProperties.getAvailablePlayers().size());
        assertEquals(PlayerProperties.HUMAN, PlayerProperties.getPlayer(ChessType.BLACK));
        assertEquals("alphabeta", PlayerProperties.getPlayer(ChessType.WHITE).id());
        assertTrue(PlayerProperties.findPlayer("alphazero").isEmpty());
    }

    @Test
    public void defaultsToHumanVsHumanWhenNoAgentsConfigured() throws Exception {
        final String config = writeConfig("empty.properties", "# no agents\n");
        PlayerProperties.parse(config);

        assertEquals(List.of(PlayerProperties.HUMAN), PlayerProperties.getAvailablePlayers());
        assertEquals(PlayerProperties.HUMAN, PlayerProperties.getPlayer(ChessType.BLACK));
        assertEquals(PlayerProperties.HUMAN, PlayerProperties.getPlayer(ChessType.WHITE));
    }

    @Test
    public void playersCanBeUpdatedAndLookedUpByIdOrName() throws Exception {
        final String config = writeConfig("lookup.properties", """
                agent.alphabeta.name=Alpha-Beta Search
                agent.alphabeta.cmd=echo alpha-beta
                agent.alphazero.cmd=echo alpha-zero
                """);
        PlayerProperties.parse(config);

        final AgentSpec alphaZero = PlayerProperties.requireAgent("AlphaZero");
        assertEquals("alphazero", alphaZero.id());
        assertEquals("AlphaZero", alphaZero.name());
        assertEquals("alphabeta", PlayerProperties.requireAgent("ALPHABETA").id());

        PlayerProperties.setPlayer(ChessType.BLACK, alphaZero);
        PlayerProperties.setPlayer(ChessType.WHITE, null);
        assertEquals("echo alpha-zero", PlayerProperties.getPlayerCommand(ChessType.BLACK));
        assertEquals(PlayerProperties.HUMAN, PlayerProperties.getPlayer(ChessType.WHITE));
    }

    @Test
    public void requireAgentRejectsHumanAndUnknownAgents() throws Exception {
        final String config = writeConfig("one.properties", "agent.greedy.cmd=echo greedy\n");
        PlayerProperties.parse(config);

        try {
            PlayerProperties.requireAgent("human");
            fail("Expected human to be rejected as an AI agent");
        } catch (final IllegalArgumentException expected) {
            assertTrue(expected.getMessage().contains("human"));
        }

        try {
            PlayerProperties.requireAgent("missing");
            fail("Expected unknown agent to be rejected");
        } catch (final IllegalArgumentException expected) {
            assertTrue(expected.getMessage().contains("missing"));
            assertTrue(expected.getMessage().contains("greedy"));
        }
    }

    @Test
    public void parseRejectsReservedHumanId() throws Exception {
        final String config = writeConfig("reserved.properties", "agent.human.cmd=echo nope\n");
        try {
            PlayerProperties.parse(config);
            fail("Expected reserved human agent id to be rejected");
        } catch (final IllegalArgumentException expected) {
            assertTrue(expected.getMessage().contains("human"));
        }
    }

    @Test
    public void parseRejectsMissingOrBlankAgentCommand() throws Exception {
        final String orphanName = writeConfig("orphan.properties", "agent.greedy.name=Greedy\n");
        try {
            PlayerProperties.parse(orphanName);
            fail("Expected orphan agent.greedy.name to be rejected");
        } catch (final IllegalArgumentException expected) {
            assertEquals("Missing required property: agent.greedy.cmd", expected.getMessage());
        }

        final String blankCmd = writeConfig("blank.properties", "agent.greedy.cmd=   \n");
        try {
            PlayerProperties.parse(blankCmd);
            fail("Expected blank agent.greedy.cmd to be rejected");
        } catch (final IllegalArgumentException expected) {
            assertEquals("Missing required property: agent.greedy.cmd", expected.getMessage());
        }
    }

    @Test
    public void parseRejectsMissingConfigurationFile() {
        final Path missingFile = Path.of("target", "missing-player.properties");
        try {
            PlayerProperties.parse(missingFile.toString());
            fail("Expected PlayerProperties.parse to reject a missing file");
        } catch (final IllegalArgumentException expected) {
            assertEquals("Player configuration file does not exist: " + missingFile, expected.getMessage());
        }
    }
}
