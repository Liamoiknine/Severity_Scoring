import React, { useState } from 'react';
import { PUBLICATION, PUBLICATION_CITATION } from '../config/publication';
import '../styles/Info2.css';

export default function Info2({ isClosed: externalIsClosed, onToggle, variant = 'visualization' }) {
    const isClosed = externalIsClosed !== undefined ? externalIsClosed : true;
    const [activeTab, setActiveTab] = useState(variant === 'calculator' ? 'calculator' : 'visualization');
    const [showReportForm, setShowReportForm] = useState(false);
    const [reportMessage, setReportMessage] = useState('');
    
    if (isClosed) return null;

    const handleReportIssue = () => {
        const subject = encodeURIComponent('Issue Report');
        const body = encodeURIComponent(
            `Hi Liam,\n\n\n` +
            `I wanted to report this about the site:\n\n\n` +
            `${reportMessage}\n\n\n` +
            `Thanks!`
        );
        window.location.href = `mailto:l.j.oiknine@wustl.edu?subject=${subject}&body=${body}`;
    };

    const visualizationContent = (
        <>
            <p>
                The <strong>control panel</strong> is where you input what data you would like to visualize. Select the manifestation(s) to analyze, and filter by sex or severity score.
            </p>
            <p>
                This tool serves as a visual aid for understanding Wolfram Syndrome based on data from our local registry, curated by the Urano Lab at Washington University in St. Louis. Each data point represents the age at which a patient from our registry (de-identified) first exhibited a specific symptom. The built-in filter for 'severity scores' is grounded in a classification system developed in our research, and orders patients by predicted disease progression (6 being the most severe).
            </p>
            <p>
                Use the <strong>tracking list</strong> to monitor specific patients within the dataset. Click <strong>Add Patient</strong> to browse the allele combinations present in the registry — "Wolfram Patients" carry two alleles, "Dominant Variant" carry one — and add any of them to your list. Tracked patients are drawn on every plot alongside the full distribution, and you can rename them or change their color from the list.
            </p>
        </>
    );

    const calculatorContent = (
        <>
            <p>
                The <strong>Severity Score Calculator</strong> predicts disease progression for Wolfram Syndrome based on genetic mutations. Enter the mutation on each allele to receive a severity score from 1-6, where 6 indicates the most severe predicted progression.
            </p>
            <p>
                <strong>How to use:</strong> Enter one mutation in each field, in either protein (p.) or coding sequence (c.) notation. <strong>Both alleles are required</strong> — the classification compares the two alleles, so a score cannot be produced from a single mutation. To examine a dominant single-allele variant, use the tracking list on the Data Visualization page instead.
            </p>
            <p>
                <strong>How the score is derived:</strong> Each allele is classified as in-frame (missense, in-frame insertion/deletion) or out-of-frame (frameshift, nonsense), and in-frame variants are then checked against the transmembrane domains of the WFS1 protein. Out-of-frame variants indicate greater severity, and among in-frame variants those lying inside a transmembrane domain indicate greater severity. The calculator shows its reasoning for each allele alongside the score.
            </p>
            <p>
                <strong>Mutation Notation:</strong> Coding entries are resolved against the WFS1 reference sequence, so c. and p. notation give the same answer for the same variant. Splice-region variants (intronic positions such as c.631+2T&gt;G) fall outside the classification and cannot be scored. See the "Expected Mutation Form" section for examples, or email l.j.oiknine@wustl.edu with questions.
            </p>
        </>
    );

    const publicationContent = (
        <p className="help-modal-citation">
            The scoring system is published in{' '}
            <a
                className="help-modal-citation-link"
                href={PUBLICATION.url}
                target="_blank"
                rel="noopener noreferrer"
            >
                {PUBLICATION.title}
            </a>
            . {PUBLICATION_CITATION}
        </p>
    );

    return (
        <div className="overlay" onClick={onToggle}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
                <div className="modal__header">
                    <h2 className="modal__title">Help</h2>
                    <button type="button" className="modal__close" onClick={onToggle} aria-label="Close help">×</button>
                </div>
                <div className="tabs help-modal-tabs">
                    <button
                        type="button"
                        className="tab"
                        role="tab"
                        aria-selected={activeTab === 'visualization'}
                        onClick={() => setActiveTab('visualization')}
                    >
                        Data Visualization
                    </button>
                    <button
                        type="button"
                        className="tab"
                        role="tab"
                        aria-selected={activeTab === 'calculator'}
                        onClick={() => setActiveTab('calculator')}
                    >
                        Severity Score Calculator
                    </button>
                </div>
                <div className="modal__body">
                    <div className="help-modal-body-content" key={activeTab}>
                        {activeTab === 'visualization' ? visualizationContent : calculatorContent}
                        {publicationContent}
                    </div>
                    <div className="help-modal-divider"></div>
                    <div className="help-modal-report-section">
                        <p className="help-modal-report-message">
                            If you encounter an issue or have a question, please report it using the button below.
                        </p>
                        {!showReportForm ? (
                            <button 
                                className="btn btn--primary btn--sm"
                                onClick={() => setShowReportForm(true)}
                            >
                                Report Issue
                            </button>
                        ) : (
                            <div className="help-modal-report-form">
                                <textarea
                                    className="textarea"
                                    placeholder="Describe your issue or question here..."
                                    value={reportMessage}
                                    onChange={(e) => setReportMessage(e.target.value)}
                                    rows={4}
                                />
                                <div className="help-modal-report-actions">
                                    <button 
                                        className="btn btn--primary btn--sm"
                                        onClick={handleReportIssue}
                                        disabled={!reportMessage.trim()}
                                    >
                                        Send Report
                                    </button>
                                    <button 
                                        className="btn btn--ghost btn--sm"
                                        onClick={() => {
                                            setShowReportForm(false);
                                            setReportMessage('');
                                        }}
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
