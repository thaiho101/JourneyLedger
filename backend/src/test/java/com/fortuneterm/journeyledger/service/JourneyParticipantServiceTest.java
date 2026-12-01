package com.fortuneterm.journeyledger.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.core.Authentication;

import com.fortuneterm.journeyledger.dto.JourneyParticipantResponse;
import com.fortuneterm.journeyledger.entity.Journey;
import com.fortuneterm.journeyledger.entity.JourneyShare;
import com.fortuneterm.journeyledger.entity.User;
import com.fortuneterm.journeyledger.enums.JourneyPermission;
import com.fortuneterm.journeyledger.exception.InvalidCredentialsException;
import com.fortuneterm.journeyledger.repository.JourneyRepository;
import com.fortuneterm.journeyledger.repository.JourneyShareRepository;
import com.fortuneterm.journeyledger.repository.UserRepository;

@ExtendWith(MockitoExtension.class)
class JourneyParticipantServiceTest {

    @Mock
    private JourneyRepository journeyRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private JourneyShareRepository journeyShareRepository;

    @Mock
    private Authentication authentication;

    @InjectMocks
    private JourneyShareService journeyShareService;

    private Journey journey;
    private User owner;
    private User editor;
    private User reader;

    private JourneyShare editorShare;
    private JourneyShare readerShare;

    @BeforeEach
    void setUp() {
        owner = createUser(
                2L,
                "Jessica",
                "Test",
                "owner@example.com"
        );

        editor = createUser(
                5L,
                "Test",
                "One",
                "editor@example.com"
        );

        reader = createUser(
                6L,
                "Test",
                "Two",
                "reader@example.com"
        );

        journey = new Journey();
        journey.setId(1L);
        journey.setJourneyName("Vietnam Trip");
        journey.setUser(owner);

        editorShare = createShare(
                editor,
                JourneyPermission.EDIT
        );

        readerShare = createShare(
                reader,
                JourneyPermission.READ
        );
    }

    @Test
    void getJourneyParticipants_shouldReturnOwnerAndSharedUsers() {
        when(authentication.getName())
                .thenReturn(owner.getEmail());

        when(userRepository.findByEmail(owner.getEmail()))
                .thenReturn(Optional.of(owner));

        when(journeyRepository.findById(1L))
                .thenReturn(Optional.of(journey));

        when(journeyShareRepository.findByJourney(journey))
                .thenReturn(List.of(
                        editorShare,
                        readerShare
                ));

        List<JourneyParticipantResponse> participants =
                journeyShareService.getJourneyParticipants(
                        1L,
                        authentication
                );

        assertEquals(3, participants.size());

        JourneyParticipantResponse ownerResponse =
                participants.get(0);

        assertEquals(owner.getId(), ownerResponse.getUserId());
        assertEquals(
                JourneyPermission.OWNER,
                ownerResponse.getPermission()
        );

        JourneyParticipantResponse editorResponse =
                participants.get(1);

        assertEquals(editor.getId(), editorResponse.getUserId());
        assertEquals(
                JourneyPermission.EDIT,
                editorResponse.getPermission()
        );

        JourneyParticipantResponse readerResponse =
                participants.get(2);

        assertEquals(reader.getId(), readerResponse.getUserId());
        assertEquals(
                JourneyPermission.READ,
                readerResponse.getPermission()
        );
    }

    @Test
    void getJourneyParticipants_shouldAllowSharedReader() {
        when(authentication.getName())
                .thenReturn(reader.getEmail());

        when(userRepository.findByEmail(reader.getEmail()))
                .thenReturn(Optional.of(reader));

        when(journeyRepository.findById(1L))
                .thenReturn(Optional.of(journey));

        when(journeyShareRepository.findByJourneyAndUser(
                journey,
                reader
        )).thenReturn(Optional.of(readerShare));

        when(journeyShareRepository.findByJourney(journey))
                .thenReturn(List.of(
                        editorShare,
                        readerShare
                ));

        List<JourneyParticipantResponse> participants =
                journeyShareService.getJourneyParticipants(
                        1L,
                        authentication
                );

        assertEquals(3, participants.size());
        assertEquals(
                JourneyPermission.OWNER,
                participants.get(0).getPermission()
        );
    }

    @Test
    void getJourneyParticipants_shouldRejectUnsharedUser() {
        User outsider = createUser(
                99L,
                "Outside",
                "User",
                "outside@example.com"
        );

        when(authentication.getName())
                .thenReturn(outsider.getEmail());

        when(userRepository.findByEmail(outsider.getEmail()))
                .thenReturn(Optional.of(outsider));

        when(journeyRepository.findById(1L))
                .thenReturn(Optional.of(journey));

        when(journeyShareRepository.findByJourneyAndUser(
                journey,
                outsider
        )).thenReturn(Optional.empty());

        assertThrows(
                InvalidCredentialsException.class,
                () -> journeyShareService.getJourneyParticipants(
                        1L,
                        authentication
                )
        );
    }

    private JourneyShare createShare(
            User user,
            JourneyPermission permission
    ) {
        JourneyShare share = new JourneyShare();

        share.setJourney(journey);
        share.setUser(user);
        share.setPermission(permission);

        return share;
    }

    private User createUser(
            Long id,
            String firstName,
            String lastName,
            String email
    ) {
        User user = new User();

        user.setId(id);
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setEmail(email);

        return user;
    }
}