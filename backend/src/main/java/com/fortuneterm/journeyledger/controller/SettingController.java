package com.fortuneterm.journeyledger.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.fortuneterm.journeyledger.dto.ChangePasswordRequest;
import com.fortuneterm.journeyledger.service.SettingsService;
import com.fortuneterm.journeyledger.enums.Currency;

import lombok.RequiredArgsConstructor;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

@RestController
@RequestMapping("/api/settings")
@RequiredArgsConstructor
public class SettingController {

    private final SettingsService settingsService;
    public record LanguagePreference(@NotNull @Pattern(regexp = "en|vi") String language) {}

    @GetMapping("/language")
    public LanguagePreference language(Authentication authentication) {
        return new LanguagePreference(settingsService.language(authentication));
    }

    @PutMapping("/language")
    public ResponseEntity<Void> language(@Valid @RequestBody LanguagePreference preference, Authentication authentication) {
        settingsService.updateLanguage(preference.language(), authentication);
        return ResponseEntity.noContent().build();
    }

    public record CurrencyPreference(@NotNull Currency currency) {}

    @PutMapping("/currency")
    public ResponseEntity<Void> currency(@Valid @RequestBody CurrencyPreference preference, Authentication authentication) {
        settingsService.updateCurrency(preference.currency(), authentication);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/password")
    public ResponseEntity<String> changePassword(@Valid @RequestBody ChangePasswordRequest req, Authentication authentication) {
        settingsService.changePassword(req, authentication);
        return ResponseEntity.ok("Password changed successfully");
    } 
}
