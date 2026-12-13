import GenericPage from '@/components/GenericPage';
import { Input, Button } from '@/components/M3eCompat';
import { Textarea } from '@/components/M3eCompat';

import { Mail, MessageSquare } from '@/components/MaterialIcons';

const Contact = () => {
    return (
        <GenericPage
            title="Contact Base"
            subtitle="Have questions about our platform, enterprise pricing, or custom CTF events? We are standing by."
            size="xl"
        >
            <div className="grid md:grid-cols-2 gap-12 not-prose">
                <div className="space-y-6">
                    <div className="bg-[var(--m3e-inverse-surface)]/50 p-6 rounded-xl border border-[var(--m3e-inverse-on-surface)]/15">
                        <h3 className="text-xl font-bold text-[var(--m3e-inverse-on-surface)] mb-4 flex items-center gap-2">
                            <Mail className="w-5 h-5 text-green-500" /> General Inquiries
                        </h3>
                        <p className="text-[var(--m3e-inverse-on-surface)]/70 mb-4">For account support, partnerships, and general questions.</p>
                        <a href="mailto:contact@rajagiri.edu" className="text-[var(--m3e-inverse-on-surface)] hover:text-green-400 font-mono transition-colors">contact@rajagiri.edu</a>
                    </div>

                    <div className="bg-[var(--m3e-inverse-surface)]/50 p-6 rounded-xl border border-[var(--m3e-inverse-on-surface)]/15">
                        <h3 className="text-xl font-bold text-[var(--m3e-inverse-on-surface)] mb-4 flex items-center gap-2">
                            <MessageSquare className="w-5 h-5 text-blue-500" /> Enterprise Sales
                        </h3>
                        <p className="text-[var(--m3e-inverse-on-surface)]/70 mb-4">For large teams and custom training deployments.</p>
                        <a href="mailto:sales@rajagiri.edu" className="text-[var(--m3e-inverse-on-surface)] hover:text-blue-400 font-mono transition-colors">sales@rajagiri.edu</a>
                    </div>
                </div>

                <form className="space-y-4 bg-[var(--m3e-inverse-surface)]/30 p-8 rounded-2xl border border-[var(--m3e-inverse-on-surface)]/50">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-[var(--m3e-inverse-on-surface)]/70">First Name</label>
                            <Input placeholder="John" className="bg-[var(--m3e-inverse-surface)] border-[var(--m3e-inverse-on-surface)]/15" />
                        </div>
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-[var(--m3e-inverse-on-surface)]/70">Last Name</label>
                            <Input placeholder="Doe" className="bg-[var(--m3e-inverse-surface)] border-[var(--m3e-inverse-on-surface)]/15" />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-[var(--m3e-inverse-on-surface)]/70">Email</label>
                        <Input placeholder="john@company.com" type="email" className="bg-[var(--m3e-inverse-surface)] border-[var(--m3e-inverse-on-surface)]/15" />
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-[var(--m3e-inverse-on-surface)]/70">Message</label>
                        <Textarea placeholder="How can we help you?" className="bg-[var(--m3e-inverse-surface)] border-[var(--m3e-inverse-on-surface)]/15 min-h-[150px]" />
                    </div>

                    <Button className="w-full bg-[var(--m3e-inverse-on-surface)] text-black hover:bg-[var(--m3e-on-surface)]/0.2">Send Transmission</Button>
                </form>
            </div>
        </GenericPage>
    );
};

export default Contact;
