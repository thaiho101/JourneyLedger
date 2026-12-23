import { useState, useSyncExternalStore } from "react";
import { getLanguage, subscribeLanguage } from "./i18n/language";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import PasswordResetPage from "./pages/PasswordResetPage";
import LoginPage from "./pages/LoginPage";
import JourneyPage from "./pages/JourneyPage";
import RegisterPage from "./pages/RegisterPage";
import AccountPage from "./pages/AccountPage";
import CreateJourneyPage from "./pages/CreateJourneyPage";
import UpdateJourneyPage from "./pages/UpdateJourneyPage";
import TransactionPage from "./pages/TransactionPage";
import SettingsPage from "./pages/SettingsPage";
import ShareJourneyPage from "./pages/ShareJourneyPage";

import { MobileDockContext } from "./components/mobileDockContext";

import "./App.css";

function App() {
  useSyncExternalStore(subscribeLanguage, getLanguage);
  const [dockPosition] = useState(() => {
    let index = null;
    return {
      get: () => index,
      set: (value) => { index = value; },
    };
  });
  return (
    <BrowserRouter>
      <MobileDockContext.Provider value={dockPosition}>
        <Routes>
          <Route path="/login" element={<LoginPage />}></Route>
          <Route path="/forgot-password" element={<PasswordResetPage key="request" />} />
          <Route path="/reset-password" element={<PasswordResetPage key="reset" reset />} />
          <Route path="/register" element={<RegisterPage />}></Route>
          <Route path="/journeys" element={<JourneyPage />}></Route>
          <Route path="/account" element={<AccountPage />}></Route>
          <Route path="/journeys/createjourney" element={<CreateJourneyPage />}></Route>
          <Route path="/journeys/:journeyId/edit" element={<UpdateJourneyPage />}></Route>
          <Route path="/journeys/:journeyId/transactions" element={<TransactionPage />}></Route>

          <Route path="/journeys/:journeyId/shares" element={<ShareJourneyPage />}></Route>

          <Route path="/settings" element={<SettingsPage />}></Route>

          <Route path="/" element={<LoginPage />}></Route>
        </Routes>
      </MobileDockContext.Provider>
    </BrowserRouter>
  );
}

export default App;