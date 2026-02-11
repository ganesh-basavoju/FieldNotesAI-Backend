const mongoose = require('mongoose');

const MeetingSchema = new mongoose.Schema({
    jobId: {
        type: String, // Links to Job Management System
        required: true,
        index: true 
    },
    pmId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true, // Strict ownership for "PM's own notes"
        index: true
    },
    meetingType: {
        type: String, // 'Scope', 'Safety', 'Coordination', etc.
        required: true
    },
    participants: [{
        name: String,
        role: {
            type: String,
            enum: ['PM', 'Subcontractor', 'Homeowner', 'Vendor', 'Internal', 'Other']
        },
        consentGiven: {
            type: Boolean,
            required: true // Mandatory consent tracking
        },
        consentMethod: {
           type: String,
           enum: ['Verbal', 'Written', 'Contractual', 'Implicit'] 
        }
    }],
    consentRecord: {
        method: {
            type: String,
            enum: ['Verbal', 'Digital', 'Contractual'],
            required: true
        },
        timestamp: { type: Date, default: Date.now },
        deviceFingerprint: String
    },
    // The "Structured Summary" / Edited Transcription
    summary: {
        type: String,
        required: true
    },
    // Raw Transcript (Immutable Log)
    transcript: [{
        speakerName: String,
        text: String,
        time: String,
        confidence: Number
    }],
    // Action Items (Extracted & Assigned)
    actionItems: {
        pm: [{
            title: String,
            dueDate: Date,
            status: { type: String, default: 'Open' }
        }],
        otherParties: [{
            title: String,
            assignee: String,
            dueDate: Date,
            status: { type: String, default: 'Open' }
        }]
    },
    // V3.0 Intelligence Metrics
    confidenceMetrics: {
        transcriptionScore: Number, // 0-100
        diarizationScore: Number,   // 0-100
        actionItemReliability: Number // 0-100
    },
    // Governance & Defensibility
    versions: [{
        versionNumber: Number,
        summary: String,
        actionItems: Object,
        editedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: String, // Reason for edit
        timestamp: Date
    }],
    approval: {
        status: {
            type: String,
            enum: ['Pending', 'Approved', 'Discarded', 'Flagged'],
            default: 'Pending'
        },
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        approvalDate: Date
    },
    legalHold: {
        type: Boolean,
        default: false,
        description: "Prevents deletion if part of a legal dispute"
    },
    timestamp: {
        type: Date,
        default: Date.now
    },
    originalRecordingId: {
        type: String, 
        index: true
    }
});

module.exports = mongoose.model('Meeting', MeetingSchema);
