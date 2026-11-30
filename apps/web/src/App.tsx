import { useEffect, useState } from 'react';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { Manifesto } from './components/Manifesto';
import { DualAudience } from './components/DualAudience';
import { BentoGrid } from './components/BentoGrid';
import { SecurityIntermediary } from './components/SecurityIntermediary';
import { Pricing, type WaitlistProfile } from './components/Pricing';
import { Faq } from './components/Faq';
import { WaitlistForm } from './components/WaitlistForm';
import { Footer } from './components/Footer';

export function App() {
  const [theme, setTheme] = useState<'normal' | 'sunlight'>('normal');
  const [selectedProfile, setSelectedProfile] = useState<WaitlistProfile>('owner_diaspora');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'normal' ? 'sunlight' : 'normal'));
  };

  return (
    <div className="min-h-screen bg-[var(--color-ivory)] text-[var(--color-text-primary)]">
      <Navbar theme={theme} onToggleTheme={toggleTheme} />
      <main>
        <Hero />
        <Manifesto />
        <DualAudience />
        <BentoGrid />
        <SecurityIntermediary />
        <Pricing onSelectPlan={setSelectedProfile} />
        <Faq />
        <WaitlistForm
          selectedProfile={selectedProfile}
          onProfileChange={setSelectedProfile}
        />
      </main>
      <Footer />
    </div>
  );
}

export default App;
