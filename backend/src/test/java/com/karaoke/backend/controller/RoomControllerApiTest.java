package com.karaoke.backend.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.karaoke.backend.model.GameSettings;
import com.karaoke.backend.model.GameState;
import com.karaoke.backend.model.MessageType;
import com.karaoke.backend.model.Room;
import com.karaoke.backend.model.SocketMessage;
import com.karaoke.backend.model.Song;
import com.karaoke.backend.persistence.SongRepository;
import com.karaoke.backend.service.GameConfigService;
import com.karaoke.backend.service.PlayerAuthService;
import com.karaoke.backend.service.RoomService;
import com.karaoke.backend.service.SongCatalog;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.List;

import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:roomapi;DB_CLOSE_DELAY=-1",
        "app.allowed-origins=http://localhost:5173"
})
@AutoConfigureMockMvc
class RoomControllerApiTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private GameConfigService gameConfigService;

    @Autowired
    private SongCatalog songCatalog;

    @Autowired
    private SongRepository songRepository;

    @Autowired
    private RoomService roomService;

    @Autowired
    private PlayerAuthService playerAuthService;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        gameConfigService.reset("test");
        if (songRepository.count() == 0) {
            songCatalog.addSong("Test Song", "https://res.cloudinary.com/demo/video/upload/v1/test.mp4",
                    null, 15.0, "la la la", List.of(220.0, 330.0), "test");
        }
    }

    @Test
    void createListRejoinAndLeaveFollowContract() throws Exception {
        MvcResult createResult = mockMvc.perform(post("/api/rooms/create")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomName\":\"Phòng Test\",\"userName\":\"Host\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.roomName").value("Phòng Test"))
                .andExpect(jsonPath("$.room.maxPlayers").value(4))
                .andExpect(jsonPath("$.settings.maxRounds").value(3))
                .andExpect(jsonPath("$.sessionToken").isNotEmpty())
                .andReturn();

        JsonNode created = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String roomId = created.get("room").get("roomId").asText();
        String token = created.get("sessionToken").asText();

        MvcResult listResult = mockMvc.perform(get("/api/rooms/list"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.roomId=='" + roomId + "')]", hasSize(1)))
                .andReturn();
        JsonNode listedRooms = objectMapper.readTree(listResult.getResponse().getContentAsString());
        JsonNode listedRoom = null;
        for (JsonNode entry : listedRooms) {
            if (roomId.equals(entry.path("roomId").asText())) {
                listedRoom = entry;
                break;
            }
        }
        assertTrue(listedRoom != null, "Created room must appear in /api/rooms/list");
        assertFalse(listedRoom.hasNonNull("upcomingVideoUrl"), "Lobby listing must hide upcomingVideoUrl");
        assertFalse(listedRoom.hasNonNull("players"), "Lobby listing must hide players");
        assertFalse(listedRoom.hasNonNull("activeRound"), "Lobby listing must hide activeRound");
        assertFalse(listedRoom.hasNonNull("recentMessages"), "Lobby listing must hide recentMessages");

        mockMvc.perform(post("/api/rooms/rejoin")
                        .header("X-Session-Token", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.roomId").value(roomId))
                .andExpect(jsonPath("$.user.userName").value("Host"));

        mockMvc.perform(post("/api/rooms/leave")
                        .header("X-Session-Token", token))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/rooms/rejoin")
                        .header("X-Session-Token", token))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("SESSION_INVALID"));
    }

    @Test
    void createAndJoinValidateBodiesAndDynamicMaxPlayers() throws Exception {
        mockMvc.perform(post("/api/rooms/create"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_ROOM_REQUEST"));

        mockMvc.perform(post("/api/rooms/join"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_ROOM_REQUEST"));

        gameConfigService.update(new GameSettings(3, 2, 5, 3, 60, 15, 15, 3, 5, 70, 0.4), "boss");

        MvcResult createResult = mockMvc.perform(post("/api/rooms/create")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomName\":\"Phòng Nhỏ\",\"userName\":\"Host\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.maxPlayers").value(2))
                .andReturn();

        String roomId = objectMapper.readTree(createResult.getResponse().getContentAsString())
                .get("room").get("roomId").asText();

        mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"" + roomId + "\",\"userName\":\"Guest1\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.playerCount").value(2));

        mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"" + roomId + "\",\"userName\":\"Guest2\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ROOM_FULL"));
    }

    @Test
    void rejoinRestoresActiveRoundDuringPlaySegmentAndPerformance() throws Exception {
        MvcResult createResult = mockMvc.perform(post("/api/rooms/create")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomName\":\"Phòng Rejoin\",\"userName\":\"Host\"}"))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode created = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String roomId = created.get("room").get("roomId").asText();
        String hostToken = created.get("sessionToken").asText();

        MvcResult joinResult = mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"" + roomId + "\",\"userName\":\"Listener\"}"))
                .andExpect(status().isOk())
                .andReturn();
        String listenerToken = objectMapper.readTree(joinResult.getResponse().getContentAsString())
                .get("sessionToken").asText();

        Room room = roomService.requireRoom(roomId);
        Song song = songCatalog.pickRandom(new java.util.HashSet<>());
        room.setCurrentSong(song);
        room.setCurrentVideoId(song.getId());
        room.setSegmentStartEpochMillis(System.currentTimeMillis() - 4_000L);
        room.setGameState(GameState.PLAY_SEGMENT);

        mockMvc.perform(post("/api/rooms/rejoin")
                        .header("X-Session-Token", listenerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.gameState").value("PLAY_SEGMENT"))
                .andExpect(jsonPath("$.room.players", hasSize(2)))
                .andExpect(jsonPath("$.room.activeRound.musicInfo.videoUrl").value(song.getVideoUrl()))
                .andExpect(jsonPath("$.room.activeRound.musicInfo.isPlaying").value(true))
                .andExpect(jsonPath("$.room.activeRound.musicInfo.startSeconds").isNumber())
                .andExpect(jsonPath("$.room.activeRound.songName").value(song.getSongName()))
                .andExpect(jsonPath("$.room.activeRound.listenDuration").value(song.getListenDuration()));

        // Transition to PERFORMANCE with Host as singer and verify Listener receives singer + lyrics + remaining seconds
        room.setCurrentPerformanceUser(room.getUsers().get(0));
        room.setPerformanceStartEpochMillis(System.currentTimeMillis() - 10_000L);
        room.setGameState(GameState.PERFORMANCE);

        mockMvc.perform(post("/api/rooms/rejoin")
                        .header("X-Session-Token", listenerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.gameState").value("PERFORMANCE"))
                .andExpect(jsonPath("$.room.activeRound.currentSongLyrics").value(song.getOriginalLyrics()))
                .andExpect(jsonPath("$.room.activeRound.currentPerformanceUser.userName").value("Host"))
                .andExpect(jsonPath("$.room.activeRound.remainingPerformanceSeconds").isNumber())
                .andExpect(jsonPath("$.room.activeRound.musicInfo.isPlaying").value(false));

        // Cleanup
        mockMvc.perform(post("/api/rooms/leave").header("X-Session-Token", listenerToken));
        mockMvc.perform(post("/api/rooms/leave").header("X-Session-Token", hostToken));
    }

    @Test
    void createRejectsOversizedJsonBody() throws Exception {
        String oversizedBody = "{\"roomName\":\"Phong\",\"userName\":\"" + "x".repeat(263_000) + "\"}";
        mockMvc.perform(post("/api/rooms/create")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(oversizedBody))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.code").value("PAYLOAD_TOO_LARGE"));
    }

    @Test
    void joinRoomNormalizesLeadingHashWhitespaceAndUppercase() throws Exception {
        MvcResult createResult = mockMvc.perform(post("/api/rooms/create")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomName\":\"Phòng Norm\",\"userName\":\"Host\"}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode created = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String canonicalRoomId = created.get("room").get("roomId").asText();
        String hostToken = created.get("sessionToken").asText();

        String messyCode = "  #" + canonicalRoomId.toUpperCase(java.util.Locale.ROOT) + "  ";
        MvcResult joinResult = mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"" + messyCode + "\",\"userName\":\"GuestNorm\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.roomId").value(canonicalRoomId))
                .andExpect(jsonPath("$.room.playerCount").value(2))
                .andReturn();
        String guestToken = objectMapper.readTree(joinResult.getResponse().getContentAsString())
                .get("sessionToken").asText();

        mockMvc.perform(post("/api/rooms/leave").header("X-Session-Token", guestToken));
        mockMvc.perform(post("/api/rooms/leave").header("X-Session-Token", hostToken));
    }

    @Test
    void syncIdentityUpgradesGuestSeatInPlaceWithoutLosingScoreOrHostState() throws Exception {
        MvcResult createResult = mockMvc.perform(post("/api/rooms/create")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomName\":\"Phòng Sync\",\"userName\":\"GuestHost\"}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode created = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String roomId = created.get("room").get("roomId").asText();
        String sessionToken = created.get("sessionToken").asText();
        String originalUserId = created.get("user").get("userId").asText();

        Room room = roomService.requireRoom(roomId);
        room.getUserById(originalUserId).setScore(7);

        String suffix = java.util.UUID.randomUUID().toString().substring(0, 6);
        PlayerAuthService.AuthResponseDto reg = playerAuthService.register(
                new PlayerAuthService.RegisterRequest("sync_" + suffix, "secret123", "Synced Singer", null),
                "127.0.0.1", "JUnit");
        playerAuthService.updateProfile(reg.player().id(),
                new PlayerAuthService.UpdateProfileRequest("Synced Singer", null, "mic-star"));

        mockMvc.perform(post("/api/rooms/sync-identity")
                        .header("X-Session-Token", sessionToken)
                        .header("Authorization", "Bearer " + reg.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.userId").value(originalUserId))
                .andExpect(jsonPath("$.user.userName").value("Synced Singer"))
                .andExpect(jsonPath("$.user.accountId").value(reg.player().id()))
                .andExpect(jsonPath("$.user.avatarUrl").value("preset:mic-star"))
                .andExpect(jsonPath("$.user.isGuest").value(false))
                .andExpect(jsonPath("$.user.isHost").value(true))
                .andExpect(jsonPath("$.user.isReady").value(true))
                .andExpect(jsonPath("$.user.score").value(7));

        mockMvc.perform(post("/api/rooms/leave").header("X-Session-Token", sessionToken));
    }

    @Test
    void chatRingBufferReplaysSinceJoinWithoutLeakingPreJoinHistoryAndCapsAt30() throws Exception {
        MvcResult createResult = mockMvc.perform(post("/api/rooms/create")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomName\":\"Phòng Chat\",\"userName\":\"Host\"}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode created = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String roomId = created.get("room").get("roomId").asText();
        String hostToken = created.get("sessionToken").asText();
        Room room = roomService.requireRoom(roomId);

        long now = System.currentTimeMillis();
        // Old message sent 10 seconds before guest joins
        room.addChatMessage(new SocketMessage(MessageType.CHAT, "Old secret message", "u0", "Host",
                roomId, "msg-old", now - 10_000L));

        MvcResult joinResult = mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"" + roomId + "\",\"userName\":\"LateGuest\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.recentMessages", hasSize(0)))
                .andReturn();
        String guestToken = objectMapper.readTree(joinResult.getResponse().getContentAsString())
                .get("sessionToken").asText();

        // Add 35 messages after guest joined -> ring buffer caps at 30
        for (int i = 1; i <= 35; i++) {
            room.addChatMessage(new SocketMessage(MessageType.CHAT, "Hello " + i, "u0", "Host",
                    roomId, "msg-" + i, System.currentTimeMillis() + i));
        }

        mockMvc.perform(post("/api/rooms/rejoin")
                        .header("X-Session-Token", guestToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.room.recentMessages", hasSize(30)))
                .andExpect(jsonPath("$.room.recentMessages[0].messageId").value("msg-6"))
                .andExpect(jsonPath("$.room.recentMessages[29].messageId").value("msg-35"));

        mockMvc.perform(post("/api/rooms/leave").header("X-Session-Token", guestToken));
        mockMvc.perform(post("/api/rooms/leave").header("X-Session-Token", hostToken));
    }

    @Test
    void createAndJoinAccept32CharDisplayNamesAndReject33Chars() throws Exception {
        String name32 = "Nguyễn Hoàng Minh Quân Ca Sĩ VIP"; // exactly 32 chars
        org.junit.jupiter.api.Assertions.assertEquals(32, name32.length());
        String name33 = name32 + "!";

        MvcResult createResult = mockMvc.perform(post("/api/rooms/create")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomName\":\"Phòng 32 Ký Tự\",\"userName\":\"" + name32 + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.userName").value(name32))
                .andReturn();

        JsonNode created = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String roomId = created.get("room").get("roomId").asText();
        String hostToken = created.get("sessionToken").asText();

        MvcResult joinResult = mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"" + roomId + "\",\"userName\":\"" + name32 + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.userName").value(name32))
                .andReturn();
        String guestToken = objectMapper.readTree(joinResult.getResponse().getContentAsString())
                .get("sessionToken").asText();

        mockMvc.perform(post("/api/rooms/join")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roomId\":\"" + roomId + "\",\"userName\":\"" + name33 + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("USER_NAME_INVALID"));

        mockMvc.perform(post("/api/rooms/leave").header("X-Session-Token", guestToken));
        mockMvc.perform(post("/api/rooms/leave").header("X-Session-Token", hostToken));
    }
}
