import { SmoothScroll } from '@/components/landing/SmoothScroll';
import { Hero } from '@/components/landing/Hero';
import { Features } from '@/components/landing/Features';
import { TaglineReveal } from '@/components/landing/TaglineReveal';
import { ScrollProgress } from '@/components/landing/ScrollProgress';
import { CtaBanner } from '@/components/landing/CtaBanner';
import Footer from '@/components/Footer';

const LandingPage = () => {
  return (
    <SmoothScroll>
      <div className="landing-flat-buttons relative bg-[var(--m3e-surface)] selection:bg-[var(--m3e-primary)] selection:text-[var(--m3e-on-primary)]">
        <ScrollProgress />
        <main>
          <Hero />
          <Features />
          <TaglineReveal />
          <CtaBanner />
        </main>
        <Footer />
      </div>
    </SmoothScroll>
  );
};

export default LandingPage;
