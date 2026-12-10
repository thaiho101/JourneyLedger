package com.fortuneterm.journeyledger;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.UUID;

import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.repository.UserRepository;
import com.fortuneterm.journeyledger.service.JwtService;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
class JourneyledgerApplicationTests {
    @Autowired private MockMvc http;
    @Autowired private UserRepository users;
    @Autowired private PasswordEncoder passwords;
    @Autowired private JwtService jwt;

    @Test
    void contextLoads() {
    }

    @Test
    @Transactional
    void passwordResetRevokesPriorJwtAndRejectsTokenReplay() throws Exception {
        String token = "a".repeat(43);
        User user = new User();
        user.setEmail("reset-test-" + UUID.randomUUID() + "@example.com");
        user.setFirstName("Reset");
        user.setLastName("Test");
        user.setPreferredCurrency(Currency.USD);
        user.setDateInitialized(LocalDateTime.now(ZoneOffset.UTC));
        user.setPassword(passwords.encode("previous test password"));
        user.setPasswordResetHash(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(token.getBytes(StandardCharsets.US_ASCII))));
        user.setPasswordResetExpiresAt(LocalDateTime.now(ZoneOffset.UTC).plusMinutes(15));
        users.saveAndFlush(user);
        String oldAuthorization = "Bearer " + jwt.generateToken(user);

        http.perform(get("/api/auth/me").header("Authorization", oldAuthorization))
                .andExpect(status().isOk());

        String resetBody = """
                {"token":"%s","password":"replacement test password"}
                """.formatted(token);
        http.perform(post("/api/auth/reset-password").contentType(MediaType.APPLICATION_JSON).content(resetBody))
                .andExpect(status().isOk());
        http.perform(post("/api/auth/reset-password").contentType(MediaType.APPLICATION_JSON).content(resetBody))
                .andExpect(status().isBadRequest());
        http.perform(get("/api/auth/me").header("Authorization", oldAuthorization))
                .andExpect(status().isForbidden());

        http.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("""
                {"email":"%s","password":"replacement test password"}
                """.formatted(user.getEmail())))
                .andExpect(status().isOk());
    }
}
