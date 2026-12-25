package com.zhixiangli.gomoku.console.common;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Cross-platform helper subprocess used by console tests (avoids POSIX-only sh/sleep on Windows).
 */
public final class FakeAgentMain {

    private FakeAgentMain() {
    }

    public static List<String> command(final String... args) {
        final boolean isWindows = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).startsWith("win");
        final String javaBin = Path.of(System.getProperty("java.home"), "bin", isWindows ? "java.exe" : "java")
                .toString();
        final List<String> cmd = new ArrayList<>();
        cmd.add(javaBin);
        cmd.add("-cp");
        cmd.add(System.getProperty("java.class.path"));
        cmd.add(FakeAgentMain.class.getName());
        for (final String arg : args) {
            cmd.add(arg);
        }
        return cmd;
    }

    public static String shellCommand(final String... args) {
        final StringBuilder sb = new StringBuilder();
        for (final String part : command(args)) {
            if (sb.length() > 0) {
                sb.append(' ');
            }
            if (part.matches(".*[\\s;&()].*")) {
                sb.append('"').append(part).append('"');
            } else {
                sb.append(part);
            }
        }
        return sb.toString();
    }

    public static String propertiesCommand(final String... args) {
        return shellCommand(args).replace("\\", "\\\\");
    }

    public static void main(final String[] args) throws Exception {
        final String mode = args[0];
        switch (mode) {
            case "exit" -> System.exit(0);
            case "sleep" -> Thread.sleep(Long.parseLong(args[1]));
            case "stderr-flood" -> {
                for (int i = 0; i < 1000; i++) {
                    System.err.println("diagnostic");
                }
                System.err.flush();
                System.out.println("response");
                System.out.flush();
            }
            case "stderr-warn" -> {
                System.err.println("boom");
                System.err.flush();
                System.out.println("ready");
                System.out.flush();
            }
            case "invalid-move" -> {
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
                    reader.readLine();
                }
                System.out.println("{\"rowIndex\":15,\"columnIndex\":0}");
                System.out.flush();
            }
            case "play-row" -> playRow(Integer.parseInt(args[1]), -1);
            case "fail-after" -> playRow(Integer.parseInt(args[1]), Integer.parseInt(args[2]));
            case "sleep-then-move" -> {
                final long delayMs = Long.parseLong(args[1]);
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
                    if (reader.readLine() != null) {
                        Thread.sleep(delayMs);
                        System.out.println("{\"rowIndex\":7,\"columnIndex\":7}");
                        System.out.flush();
                    }
                }
            }
            default -> throw new IllegalArgumentException("Unknown mode: " + mode);
        }
    }

    private static void playRow(final int preferredRow, final int failAfterMoves) throws Exception {
        int movesMade = 0;
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty()) {
                    continue;
                }
                if ((failAfterMoves >= 0) && (movesMade >= failAfterMoves)) {
                    System.exit(1);
                }
                final JsonObject req = JsonParser.parseString(line).getAsJsonObject();
                final String board = req.get("chessboard").getAsString();
                final Set<Integer> occupied = parseOccupied(board);
                int chosenRow = -1;
                int chosenCol = -1;
                for (int c = 0; c < 15; c++) {
                    if (!occupied.contains(preferredRow * 15 + c)) {
                        chosenRow = preferredRow;
                        chosenCol = c;
                        break;
                    }
                }
                if (chosenRow < 0) {
                    outer:
                    for (int r = 0; r < 15; r++) {
                        for (int c = 0; c < 15; c++) {
                            if (!occupied.contains(r * 15 + c)) {
                                chosenRow = r;
                                chosenCol = c;
                                break outer;
                            }
                        }
                    }
                }
                if (chosenRow < 0) {
                    break;
                }
                System.out.println("{\"rowIndex\":" + chosenRow + ",\"columnIndex\":" + chosenCol + "}");
                System.out.flush();
                movesMade++;
            }
        }
    }

    private static Set<Integer> parseOccupied(final String board) {
        final Set<Integer> occupied = new HashSet<>();
        if (board.isEmpty()) {
            return occupied;
        }
        for (final String token : board.split(";")) {
            final int row = Character.digit(token.charAt(2), 16);
            final int col = Character.digit(token.charAt(3), 16);
            occupied.add(row * 15 + col);
        }
        return occupied;
    }

}
