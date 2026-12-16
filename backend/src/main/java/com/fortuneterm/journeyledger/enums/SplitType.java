package com.fortuneterm.journeyledger.enums;

public enum SplitType {
    NONE, EQUAL, EXACT, TREAT, SELF_PAID;

    public boolean hasShares() {
        return this == EQUAL || this == EXACT || this == TREAT;
    }
}
