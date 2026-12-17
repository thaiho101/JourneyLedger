package com.fortuneterm.journeyledger.controller;

import com.fortuneterm.journeyledger.service.AuthService;
import com.fortuneterm.journeyledger.service.AvatarService;
import com.fortuneterm.journeyledger.service.JourneyShareService;
import java.io.IOException;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.context.request.WebRequest;

@RestController
public class AvatarController {
    private final AuthService authService;
    private final AvatarService avatars;

    private final JourneyShareService shares;

    public AvatarController(AuthService authService, AvatarService avatars, JourneyShareService shares) {
        this.authService = authService;
        this.avatars = avatars;
        this.shares = shares;
    }

    @GetMapping("/api/account/avatar")
    public ResponseEntity<byte[]> get(Authentication authentication, WebRequest request) throws IOException {
        return imageResponse(authService.getCurrentUser(authentication).getId(), request);
    }

    @GetMapping("/api/journeys/{journeyId}/participants/{userId}/avatar")
    public ResponseEntity<byte[]> getParticipant(@PathVariable Long journeyId, @PathVariable Long userId,
            Authentication authentication, WebRequest request) throws IOException {
        if (!shares.canViewParticipantAvatar(journeyId, userId, authentication)) {
            return ResponseEntity.notFound().cacheControl(CacheControl.noStore()).build();
        }
        return imageResponse(userId, request);
    }

    private ResponseEntity<byte[]> imageResponse(Long userId, WebRequest request) throws IOException {
        byte[] image = avatars.read(userId);
        if (image == null) {
            return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
        }
        String version = "\"" + java.util.UUID.nameUUIDFromBytes(image) + "\"";
        if (request.checkNotModified(version)) {
            return null;
        }
        return ResponseEntity.ok().eTag(version).cacheControl(CacheControl.noCache().cachePrivate())
                .contentType(MediaType.parseMediaType("image/webp")).body(image);
    }

    @PutMapping(path = "/api/account/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Void> update(Authentication authentication, @RequestParam("image") MultipartFile image)
            throws IOException {
        avatars.update(authService.getCurrentUser(authentication).getId(), image);
        return ResponseEntity.noContent().build();
    }
}
