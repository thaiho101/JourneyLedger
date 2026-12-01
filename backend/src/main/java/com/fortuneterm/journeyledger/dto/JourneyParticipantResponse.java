package com.fortuneterm.journeyledger.dto;

import com.fortuneterm.journeyledger.enums.JourneyPermission;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class JourneyParticipantResponse {

    private Long userId;
    private String firstName;
    private String lastName;
    private String email;
    private JourneyPermission permission;
}