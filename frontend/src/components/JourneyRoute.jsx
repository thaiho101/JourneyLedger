import { GiAirplaneDeparture } from "react-icons/gi";

const countryCodes = {
    Argentina: "AR", Australia: "AU", Austria: "AT", Belgium: "BE", Brazil: "BR",
    Canada: "CA", Chile: "CL", China: "CN", Colombia: "CO", "Czech Republic": "CZ",
    Denmark: "DK", Egypt: "EG", Finland: "FI", France: "FR", Germany: "DE",
    Greece: "GR", Hungary: "HU", Iceland: "IS", India: "IN", Indonesia: "ID",
    Ireland: "IE", Italy: "IT", Japan: "JP", Malaysia: "MY", Maldives: "MV",
    Mexico: "MX", Morocco: "MA", "New Zealand": "NZ", Norway: "NO", Philippines: "PH",
    Portugal: "PT", Qatar: "QA", Russia: "RU", "Saudi Arabia": "SA", Singapore: "SG",
    "South Africa": "ZA", "South Korea": "KR", Spain: "ES", Sweden: "SE", Switzerland: "CH",
    Taiwan: "TW", Thailand: "TH", Turkey: "TR", "United Arab Emirates": "AE",
    "United Kingdom": "GB", "United States": "US", Vietnam: "VN",
};

function JourneyCountry({ name }) {
    const country = name?.trim();
    const code = Object.hasOwn(countryCodes, country) ? countryCodes[country] : null;
    const flag = code && String.fromCodePoint(...Array.from(code, letter => 0x1f1e6 + letter.charCodeAt(0) - 65));
    return (
        <span className="journey-route-country">
            {flag && <span className="journey-route-flag" aria-hidden="true">{flag}</span>}
            <span>{country}</span>
        </span>
    );
}

export default function JourneyRoute({ origin, destination }) {
    if (!origin?.trim() && !destination?.trim()) return null;

    return (
        <span className="journey-route">
            {origin?.trim() && <JourneyCountry name={origin} />}
            {origin?.trim() && destination?.trim() && <GiAirplaneDeparture role="img" aria-label="to" />}
            {destination?.trim() && <JourneyCountry name={destination} />}
        </span>
    );
}
