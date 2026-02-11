const mongoose = require('mongoose');

const AuditLogSchema = new mongoose.Schema({
    action: {
        type: String,
        required: true,
        // e.g. 'MEETING_CREATED', 'NOTE_EDITED', 'NOTE_APPROVED', 'CONSENT_RECORDED'
    },
    entityId: {
        type: String, // ID of Meeting or Job
        required: true,
        index: true
    },
    entityType: {
        type: String,
        enum: ['Meeting', 'Job', 'User'],
        default: 'Meeting'
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: false // System actions might not have user ID
    },
    details: {
        type: mongoose.Schema.Types.Mixed, // flexible object for diffs or metadata
    },
    ipAddress: String,
    timestamp: {
        type: Date,
        default: Date.now,
        immutable: true // Key for auditability
    }
});

module.exports = mongoose.model('AuditLog', AuditLogSchema);
