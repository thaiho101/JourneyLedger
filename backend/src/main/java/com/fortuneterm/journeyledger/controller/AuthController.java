package com.fortuneterm.journeyledger.controller;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.fortuneterm.journeyledger.service.AuthService;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.fortuneterm.journeyledger.service.PasswordResetService;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import com.fortuneterm.journeyledger.dto.RegisterRequest;
import com.fortuneterm.journeyledger.dto.RegisterResponse;
import com.fortuneterm.journeyledger.dto.UserResponse;
import com.fortuneterm.journeyledger.dto.LoginRequest;
import com.fortuneterm.journeyledger.dto.LoginResponse;

import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.server.ResponseStatusException;



import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {
    private final AuthService authService;

    private final PasswordResetService passwordResetService;

    @PostMapping("/forgot-password")
    public ResponseEntity<Map<String, String>> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        if (!passwordResetService.request(request.email())) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("message", "Password reset is temporarily unavailable."));
        }
        return ResponseEntity.accepted().body(Map.of("message",
                "If an account exists for that email, we will send a password reset link."));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<Map<String, String>> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        if (request.password().getBytes(StandardCharsets.UTF_8).length > 72) {
            return ResponseEntity.badRequest().body(Map.of("message", "Password must be at most 72 UTF-8 bytes."));
        }
        if (!passwordResetService.reset(request.token(), request.password())) {
            return ResponseEntity.badRequest().body(Map.of("message", "This reset link is invalid or expired."));
        }
        return ResponseEntity.ok(Map.of("message", "Password updated. You can now log in."));
    }

    public record ForgotPasswordRequest(@NotBlank @Email @Size(max = 100) String email) {}

    public record ResetPasswordRequest(
            @NotBlank @Pattern(regexp = "[A-Za-z0-9_-]{43}") String token,
            @NotBlank @Size(min = 12, max = 72) String password) {}

    @PostMapping("/register")
    public RegisterResponse register(@Valid @RequestBody RegisterRequest request) {
        if (request.getPassword().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be at most 72 UTF-8 bytes.");
        }
        return authService.register(request);
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest req) {
        return authService.login(req);
    }

    @GetMapping("/me")
    public UserResponse me(Authentication authentication) {


        return authService.getCurrentUser(authentication);

    }
    
}
