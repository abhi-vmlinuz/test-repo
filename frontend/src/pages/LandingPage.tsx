import { SmoothScroll } from '@/components/landing/SmoothScroll';
import { Hero } from '@/components/landing/Hero';
import { Features } from '@/components/landing/Features';
import { HowItWorks } from '@/components/landing/HowItWorks';
import { TaglineReveal } from '@/components/landing/TaglineReveal';
import { ScrollProgress } from '@/components/landing/ScrollProgress';
import { Faq } from '@/components/landing/Faq';
import { CtaBanner } from '@/components/landing/CtaBanner';
import { Navbar } from '@/components/landing/Navbar';
import Footer from '@/components/Footer';

const LandingPage = () => {
  return (
    <SmoothScroll>
      <div className="relative bg-[var(--m3e-surface)] selection:bg-[var(--m3e-primary)] selection:text-[var(--m3e-on-primary)]">
        <ScrollProgress />
        <Navbar />
        <main>
          <Hero />
          <Features />
          <HowItWorks />
          <TaglineReveal />
          <Faq />
          <CtaBanner />
        </main>
        <Footer />
      </div>
    </SmoothScroll>
  );
};

export default LandingPage;
