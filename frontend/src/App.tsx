import { BrowserRouter, Route, Routes } from 'react-router-dom';
import LobbyPage from './pages/LobbyPage';
import GamePage from './pages/GamePage';
import SoloGamePage from './pages/SoloGamePage';
import AdminPage from './pages/AdminPage';
import AdminLoginPage from './pages/AdminLoginPage';
import NotFoundPage from './pages/NotFoundPage';
import ServerSleepBanner from './components/ui/ServerSleepBanner';
import { PlayerAuthProvider } from './context/PlayerAuthContext';
import PlayerGlobalOverlays from './components/player/PlayerGlobalOverlays';

function App() {
  return (
    <BrowserRouter>
      <PlayerAuthProvider>
        <ServerSleepBanner />
        <PlayerGlobalOverlays />
        <Routes>
          <Route path="/" element={<LobbyPage />} />
          <Route path="/room/:roomId" element={<GamePage />} />
          <Route path="/solo" element={<SoloGamePage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </PlayerAuthProvider>
    </BrowserRouter>
  );
}

export default App;