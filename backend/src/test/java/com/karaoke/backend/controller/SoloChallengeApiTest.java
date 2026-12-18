package com.karaoke.backend.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.karaoke.backend.persistence.SongRepository;
import com.karaoke.backend.service.GameConfigService;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:soloapi;DB_CLOSE_DELAY=-1",
        "app.allowed-origins=http://localhost:5173"
})
@AutoConfigureMockMvc
class SoloChallengeApiTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private GameConfigService gameConfigService;
    @Autowired
    private SongCatalog songCatalog;
    @Autowired
    private SongRepository songRepository;

    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        gameConfigService.reset("test");
        if (songRepository.count() == 0) {
            songCatalog.addSong("Cắt Đôi Nỗi Sầu", "https://res.cloudinary.com/demo/video/upload/v1/a.mp4",
                    null, 12.0, "cắt đôi nỗi sầu", List.of(220.0, 240.0, 260.0), "test");
            songCatalog.addSong("Nơi Này Có Anh", "https://res.cloudinary.com/demo/video/upload/v1/b.mp4",
                    null, 14.0, "nơi này có anh", List.of(250.0, 270.0, 290.0), "test");
            songCatalog.addSong("Bật Tình Yêu Lên", "https://res.cloudinary.com/demo/video/upload/v1/c.mp4",
                    null, 15.0, "bật tình yêu lên", List.of(210.0, 230.0, 250.0), "test");
        }
    }

    @Test
    void dailySoloFlowEvaluatesAndSavesLeaderboard() throws Exception {
        MvcResult dailyResult = mockMvc.perform(get("/api/solo/daily"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.songs", hasSize(3)))
                .andExpect(jsonPath("$.allSongs", hasSize(3)))
                .andExpect(jsonPath("$.leaderboard", hasSize(10)))
                .andReturn();

        JsonNode dailyJson = objectMapper.readTree(dailyResult.getResponse().getContentAsString());
        String firstSongId = dailyJson.get("songs").get(0).get("id").asText();

        MvcResult evalResult = mockMvc.perform(post("/api/solo/evaluate/" + firstSongId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userLyrics\":\"la la la\",\"pitchContour\":[220.0,240.0,260.0]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.songId").value(firstSongId))
                .andExpect(jsonPath("$.referenceLyrics").isNotEmpty())
                .andExpect(jsonPath("$.proofToken").isNotEmpty())
                .andExpect(jsonPath("$.lyricsUnavailable").isBoolean())
                .andReturn();

        JsonNode evalJson = objectMapper.readTree(evalResult.getResponse().getContentAsString());
        double finalScore = evalJson.get("finalScore").asDouble();
        String proofToken = evalJson.get("proofToken").asText();

        mockMvc.perform(post("/api/solo/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"playerName\":\"MiuSolo\",\"avatarSeed\":\"seed1\",\"songScores\":[{\"songId\":\""
                                + firstSongId + "\",\"score\":" + finalScore + ",\"proofToken\":\"" + proofToken + "\"}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rank").isNumber())
                .andExpect(jsonPath("$.totalPlayersToday").value(11))
                .andExpect(jsonPath("$.totalScore").value(finalScore))
                .andExpect(jsonPath("$.leaderboard", hasSize(10)));
    }

    @Test
    void finishRejectsForgedScoreWithoutValidProof() throws Exception {
        MvcResult dailyResult = mockMvc.perform(get("/api/solo/daily"))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode dailyJson = objectMapper.readTree(dailyResult.getResponse().getContentAsString());
        String firstSongId = dailyJson.get("songs").get(0).get("id").asText();

        mockMvc.perform(post("/api/solo/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"playerName\":\"Cheater\",\"avatarSeed\":\"seed2\",\"songScores\":[{\"songId\":\""
                                + firstSongId + "\",\"score\":100.0,\"proofToken\":\"forged-token\"}]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_SOLO_SCORE_PROOF"));
    }

    @Test
    void evaluateMarksLyricsUnavailableWhenTranscriptIsEmpty() throws Exception {
        MvcResult dailyResult = mockMvc.perform(get("/api/solo/daily"))
                .andExpect(status().isOk())
                .andReturn();
        String firstSongId = objectMapper.readTree(dailyResult.getResponse().getContentAsString())
                .get("songs").get(0).get("id").asText();

        mockMvc.perform(post("/api/solo/evaluate/" + firstSongId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userLyrics\":\"\",\"pitchContour\":[220.0,240.0,260.0]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lyricsUnavailable").value(true));
    }

    @Test
    void finishAccepts32CharDisplayName() throws Exception {
        String name32 = "Nguyễn Hoàng Minh Quân Ca Sĩ VIP";
        MvcResult dailyResult = mockMvc.perform(get("/api/solo/daily"))
                .andExpect(status().isOk())
                .andReturn();
        String firstSongId = objectMapper.readTree(dailyResult.getResponse().getContentAsString())
                .get("songs").get(0).get("id").asText();

        MvcResult evalResult = mockMvc.perform(post("/api/solo/evaluate/" + firstSongId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userLyrics\":\"la la\",\"pitchContour\":[220.0,240.0,260.0]}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode evalJson = objectMapper.readTree(evalResult.getResponse().getContentAsString());
        double finalScore = evalJson.get("finalScore").asDouble();
        String proofToken = evalJson.get("proofToken").asText();

        mockMvc.perform(post("/api/solo/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"playerName\":\"" + name32 + "\",\"avatarSeed\":\"seed32\",\"songScores\":[{\"songId\":\""
                                + firstSongId + "\",\"score\":" + finalScore + ",\"proofToken\":\"" + proofToken + "\"}]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rank").isNumber());
    }
}
