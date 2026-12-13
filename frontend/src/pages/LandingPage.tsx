import { SmoothScroll } from '@/components/landing/SmoothScroll';
import { Hero } from '@/components/landing/Hero';
import { Features } from '@/components/landing/Features';
import { HowItWorks } from '@/components/landing/HowItWorks';
import { Faq } from '@/components/landing/Faq';
import { CtaBanner } from '@/components/landing/CtaBanner';
import { Navbar } from '@/components/landing/Navbar';
import Footer from '@/components/Footer';

const LandingPage = () => {
  return (
    <SmoothScroll>
      <div className="relative bg-[var(--m3e-surface)] selection:bg-[var(--m3e-primary)] selection:text-[var(--m3e-on-primary)]">
        <Navbar />
        <main>
          <Hero />
          <Features />
          <HowItWorks />
          <Faq />
          <CtaBanner />
        </main>
        <Footer />
      </div>
    </SmoothScroll>
  );
};

export default LandingPage;
