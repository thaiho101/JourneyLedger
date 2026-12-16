package com.fortuneterm.journeyledger.service;

import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.repository.UserRepository;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;

@Service
@Slf4j
public class PasswordResetService {
    private static final int TOKEN_MINUTES = 15;
    private final SecureRandom random = new SecureRandom();
    private final ThreadPoolExecutor mailQueue = new ThreadPoolExecutor(
            1, 1, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(24), new ThreadPoolExecutor.AbortPolicy());
    private final UserRepository users;
    private final PasswordEncoder passwords;
    private final TransactionTemplate transaction;
    private final RestClient resend;
    private final String from;
    private final URI resetPage;

    public PasswordResetService(UserRepository users, PasswordEncoder passwords,
            PlatformTransactionManager transactions, RestClient.Builder builder,
            @Value("${RESEND_API_KEY:}") String apiKey,
            @Value("${PASSWORD_RESET_FROM:JourneyLedger <notifications@journeyledger.fortuneterm.com>}") String from,
            @Value("${PASSWORD_RESET_URL:https://journeyledger.fortuneterm.com/reset-password}") URI resetPage) {
        this.users = users;
        this.passwords = passwords;
        this.transaction = new TransactionTemplate(transactions);
        this.from = from;
        this.resetPage = resetPage;
        boolean localHttp = "http".equals(resetPage.getScheme())
                && ("localhost".equalsIgnoreCase(resetPage.getHost()) || "127.0.0.1".equals(resetPage.getHost()));
        if ((!localHttp && !"https".equals(resetPage.getScheme())) || resetPage.getHost() == null
                || resetPage.getRawFragment() != null || resetPage.getRawQuery() != null
                || resetPage.getUserInfo() != null) {
            throw new IllegalArgumentException("PASSWORD_RESET_URL must be an HTTPS page URL or a local HTTP page URL");
        }
        var client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        var factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(Duration.ofSeconds(10));
        this.resend = apiKey.isBlank() ? null : builder.baseUrl("https://api.resend.com")
                .requestFactory(factory)
                .defaultHeaders(headers -> headers.setBearerAuth(apiKey)).build();
    }

    public boolean request(String email) {
        if (resend == null) {
            return false;
        }
        try {
            mailQueue.execute(() -> send(email));
            return true;
        } catch (RejectedExecutionException e) {
            return false;
        }
    }

    private void send(String email) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        try {
            ResetRecipient recipient = transaction.execute(status -> users.findLockedByEmail(email)
                    .map(user -> issueToken(user, token)).orElse(null));
            if (recipient != null) {
                boolean vietnamese = "vi".equals(recipient.language());
                String link = resetPage + "#" + token;
                String subject = vietnamese ? "Đặt lại mật khẩu JourneyLedger" : "Reset your JourneyLedger password";
                String message = vietnamese
                        ? "Mở liên kết này để đặt lại mật khẩu:\n\n" + link
                            + "\n\nLiên kết dùng được một lần trong 15 phút. "
                            + "Nếu bạn không yêu cầu đặt lại mật khẩu, bạn có thể bỏ qua email này."
                        : "Open this link to reset your password:\n\n" + link
                            + "\n\nThe link expires in 15 minutes and can be used once. "
                            + "If you did not request it, you can ignore this email.";
                resend.post().uri("/emails").contentType(MediaType.APPLICATION_JSON)
                        .body(Map.of("from", from, "to", List.of(recipient.email()),
                                "subject", subject, "text", message))
                        .retrieve().toBodilessEntity();
            }
        } catch (RestClientException e) {
            log.warn("Password reset email could not be sent ({})", e.getClass().getSimpleName());
        } catch (RuntimeException e) {
            log.error("Password reset request could not be processed ({})", e.getClass().getSimpleName());
        }
    }

    private record ResetRecipient(String email, String language) {}

    private ResetRecipient issueToken(User user, String token) {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        if (user.getPasswordResetExpiresAt() != null && user.getPasswordResetExpiresAt().isAfter(now)) {
            return null;
        }
        user.setPasswordResetHash(hash(token));
        user.setPasswordResetExpiresAt(now.plusMinutes(TOKEN_MINUTES));
        return new ResetRecipient(user.getEmail(), user.getPreferredLanguage());
    }

    @Transactional
    public boolean reset(String token, String password) {
        User user = users.findLockedByPasswordResetHash(hash(token)).orElse(null);
        if (user == null || user.getPasswordResetExpiresAt() == null
                || !user.getPasswordResetExpiresAt().isAfter(LocalDateTime.now(ZoneOffset.UTC))) {
            return false;
        }
        user.setPassword(passwords.encode(password));
        user.setPasswordResetHash(null);
        user.setPasswordResetExpiresAt(null);
        user.setSessionVersion(UUID.randomUUID().toString());
        return true;
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @PreDestroy
    void shutdown() {
        mailQueue.shutdownNow();
    }
}
