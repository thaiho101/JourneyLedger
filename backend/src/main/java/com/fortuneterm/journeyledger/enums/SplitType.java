package com.fortuneterm.journeyledger.enums;

public enum SplitType {
    NONE, EQUAL, EXACT, TREAT;

    public boolean hasShares() {
        return this == EQUAL || this == EXACT;
    }
}
