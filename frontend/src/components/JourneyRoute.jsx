import { countryCodes } from "../i18n/countries.js";
import { countryName, t } from "../i18n/language";
import { GiAirplaneDeparture } from "react-icons/gi";


function JourneyCountry({ name }) {
    const country = name?.trim();
    const code = Object.hasOwn(countryCodes, country) ? countryCodes[country] : null;
    const flag = code && String.fromCodePoint(...Array.from(code, letter => 0x1f1e6 + letter.charCodeAt(0) - 65));
    return (
        <span className="journey-route-country">
            {flag && <span className="journey-route-flag" aria-hidden="true">{flag}</span>}
            <span>{countryName(country)}</span>
        </span>
    );
}

export default function JourneyRoute({ origin, destination }) {
    if (!origin?.trim() && !destination?.trim()) return null;

    return (
        <span className="journey-route">
            {origin?.trim() && <JourneyCountry name={origin} />}
            {origin?.trim() && destination?.trim() && <GiAirplaneDeparture role="img" aria-label={t("to")} />}
            {destination?.trim() && <JourneyCountry name={destination} />}
        </span>
    );
}
