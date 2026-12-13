import { SmoothScroll } from '@/components/landing/SmoothScroll';
import { Hero } from '@/components/landing/Hero';
import { Features } from '@/components/landing/Features';
import { Navbar } from '@/components/landing/Navbar';
import { ParallaxDecorations } from '@/components/landing/ParallaxDecorations';
import Footer from '@/components/Footer';

const LandingPage = () => {
  return (
    <SmoothScroll>
      <div className="relative selection:bg-[var(--m3e-primary)] selection:text-[var(--m3e-on-primary)]">
        <div className="relative z-10 bg-[var(--m3e-surface)] rounded-b-3xl shadow-2xl">
          {/* Navbar is fixed, but we want it to blend with content. 
                 Ideally Navbar should be inside the scrollable area or stick to top Z-50. 
                 For now, it's fixed in Navbar component. */}
          <Navbar />
          <Hero />

          <div className="relative isolate">
            <Features />
            <ParallaxDecorations />
          </div>
        </div>

        <Footer />
      </div>
    </SmoothScroll>
  );
};

export default LandingPage;
