import { Navigate, Route, Routes } from 'react-router-dom';
import { RegistryProvider } from './data/RegistryContext';
import Registry from './pages/Registry';
import Calculator from './pages/Calculator';

// The registry is fetched once, above the routes, so moving between the two
// pages costs nothing and the calculator can show what a score looks like in
// the cohort without a second request.
export default function App() {
  return (
    <RegistryProvider>
      <Routes>
        <Route path="/" element={<Registry />} />
        <Route path="/calculator" element={<Calculator />} />
        {/* The old route name, kept so existing links and the paper's
            citation keep working. */}
        <Route path="/visualization" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </RegistryProvider>
  );
}
