import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function FinalCtaSection() {
  return (
    <section
      aria-labelledby="final-cta-heading"
      className="bg-[#171D23]/40 py-20 sm:py-24"
    >
      <div
        data-reveal
        className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8"
      >
        <p className="font-[family-name:var(--font-mono)] text-xs font-medium uppercase tracking-widest text-[#B8FF65]">
          Ready to Practice
        </p>
        <h2
          id="final-cta-heading"
          className="mt-3 font-[family-name:var(--font-heading)] text-3xl font-bold text-[#F5F7F8] sm:text-5xl"
        >
          Your Trading Journey Starts Here.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-base text-[#8A929D]">
          Set up your simulated trading workspace, receive virtual starting
          funds, and put your market ideas to the test.
        </p>
        <div className="mt-8 flex justify-center">
          <Button size="lg" asChild>
            <Link to="/register">
              <span>Create Your Free Account</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
