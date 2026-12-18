package com.karaoke.backend.controller;

import com.karaoke.backend.model.MessageType;
import com.karaoke.backend.model.Room;
import com.karaoke.backend.model.SocketMessage;
import com.karaoke.backend.model.User;
import com.karaoke.backend.service.GameService;
import com.karaoke.backend.service.PresenceRegistry;
import com.karaoke.backend.service.RateLimitService;
import com.karaoke.backend.service.RoomService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SocketControllerTest {

    private final GameService gameService = mock(GameService.class);
    private final PresenceRegistry presenceRegistry = new PresenceRegistry();
    private final RoomService roomService = mock(RoomService.class);
    private final RateLimitService rateLimitService = new RateLimitService();
    private final SimpMessagingTemplate messagingTemplate = mock(SimpMessagingTemplate.class);
    private final SocketController controller = new SocketController(
            gameService, presenceRegistry, roomService, rateLimitService, messagingTemplate);

    @BeforeEach
    void setUp() {
        Room room = new Room();
        room.setRoomId("r1");
        room.addUser(new User("u1", "Ca Sĩ 1", 0, true, true));
        when(roomService.getRoom("r1")).thenReturn(room);
        presenceRegistry.register("sess-1", "r1", "u1");
    }

    @Test
    void chatRateLimitSendsTargetedErrorNoticeToSenderInsteadOfSilentDrop() {
        for (int i = 1; i <= 5; i++) {
            controller.handleChat("r1", new SocketMessage(MessageType.CHAT, "msg " + i, "u1", "r1"), "sess-1");
        }
        verify(messagingTemplate, times(5)).convertAndSend(eq("/topic/room/r1"), any(SocketMessage.class));
        verify(messagingTemplate, never()).convertAndSendToUser(eq("u1"), eq("/queue/errors"), any());

        // 6th message within 5s window hits rate limit
        controller.handleChat("r1", new SocketMessage(MessageType.CHAT, "msg 6", "u1", "r1"), "sess-1");

        verify(messagingTemplate, times(5)).convertAndSend(eq("/topic/room/r1"), any(SocketMessage.class));
        ArgumentCaptor<SocketMessage> captor = ArgumentCaptor.forClass(SocketMessage.class);
        verify(messagingTemplate, times(1))
                .convertAndSendToUser(eq("u1"), eq("/queue/errors"), captor.capture());

        SocketMessage errMsg = captor.getValue();
        assertEquals(MessageType.ERROR, errMsg.getType());
        Map<?, ?> payload = assertInstanceOf(Map.class, errMsg.getContent());
        assertEquals("CHAT_RATE_LIMITED", payload.get("code"));
        assertEquals("Bạn gửi tin hơi nhanh, chờ vài giây nhé!", payload.get("message"));
    }
}
