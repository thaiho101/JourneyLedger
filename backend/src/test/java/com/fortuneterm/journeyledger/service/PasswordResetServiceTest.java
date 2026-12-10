package com.fortuneterm.journeyledger.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.net.URI;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Optional;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.client.RestClient;

import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.repository.UserRepository;

class PasswordResetServiceTest {
    private final UserRepository users = mock(UserRepository.class);
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(4);
    private final PasswordResetService service = new PasswordResetService(users, passwords,
            mock(PlatformTransactionManager.class), RestClient.builder(), "", "JourneyLedger",
            URI.create("https://journeyledger.example/reset-password"));

    @AfterEach
    void stopWorker() {
        service.shutdown();
    }

    @Test
    void resetClearsTokenAndChangesJwtVersion() {
        User user = new User();
        user.setEmail("member@example.com");
        user.setSessionVersion("original");
        user.setPasswordResetHash("stored hash");
        user.setPasswordResetExpiresAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(1));
        when(users.findLockedByPasswordResetHash(anyString()))
                .thenAnswer(invocation -> Optional.ofNullable(user.getPasswordResetHash()).map(hash -> user));
        JwtService jwt = new JwtService("");
        String oldJwt = jwt.generateToken(user);

        assertTrue(service.reset("test-token", "new test password"));
        assertTrue(passwords.matches("new test password", user.getPassword()));
        assertNull(user.getPasswordResetHash());
        assertNull(user.getPasswordResetExpiresAt());
        assertNotEquals(jwt.parseClaims(oldJwt).get("sessionVersion", String.class), user.getSessionVersion());
        assertFalse(service.reset("test-token", "second password"));
    }

    @Test
    void expiredTokenDoesNotChangePasswordOrSessionVersion() {
        User user = new User();
        user.setPassword("existing hash");
        user.setSessionVersion("original");
        user.setPasswordResetExpiresAt(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(1));
        when(users.findLockedByPasswordResetHash(anyString())).thenReturn(Optional.of(user));

        assertFalse(service.reset("expired-token", "new test password"));
        assertEquals("existing hash", user.getPassword());
        assertEquals("original", user.getSessionVersion());
    }
}
