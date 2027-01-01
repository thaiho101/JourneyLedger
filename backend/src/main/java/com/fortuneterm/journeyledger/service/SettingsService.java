package com.fortuneterm.journeyledger.service;

import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.fortuneterm.journeyledger.dto.ChangePasswordRequest;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.Currency;
import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.exception.UserNotFoundException;
import com.fortuneterm.journeyledger.repository.UserRepository;



import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class SettingsService {
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Transactional(readOnly = true)
    public String language(Authentication authentication) {
        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new UserNotFoundException("User not found"))
                .getPreferredLanguage();
    }

    @Transactional
    public void updateLanguage(String language, Authentication authentication) {
        User user = userRepository.findLockedByEmail(authentication.getName())
                .orElseThrow(() -> new UserNotFoundException("User not found"));
        user.setPreferredLanguage(language);
    }

    @Transactional
    public void updateCurrency(Currency currency, Authentication authentication) {
        User user = userRepository.findLockedByEmail(authentication.getName())
                .orElseThrow(() -> new UserNotFoundException("User not found"));
        user.setPreferredCurrency(currency);
    }

    @Transactional
    public void changePassword(ChangePasswordRequest req, Authentication authentication) {
        String email = authentication.getName();
        User user = userRepository.findLockedByEmail(email).orElseThrow(() -> new UserNotFoundException("User not found"));

        if (!passwordEncoder.matches(req.getCurrentPassword(), user.getPassword())) {
            throw new InvalidCredentialsException("Current Password id incorrect");
        }

        user.setPassword(passwordEncoder.encode(req.getNewPassword()));

        user.setPasswordResetHash(null);
        user.setPasswordResetExpiresAt(null);
    }
}
