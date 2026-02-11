const express = require('express');
const router = express.Router();
const Meeting = require('../models/Meeting');
const AuditLog = require('../models/AuditLog');
const auth = require('../middleware/auth');

// Helper to log audit events
const logAudit = async (action, entityId, userId, details) => {
    try {
        await AuditLog.create({
            action,
            entityId,
            userId,
            details,
            entityType: 'Meeting'
        });
    } catch (err) {
        console.error('Audit Log Failed:', err);
    }
};

// GET /:jobId/meetings - Fetch meetings for a job (Scoped to PM unless Admin)
router.get('/:jobId/meetings', auth, async (req, res) => {
    try {
        const query = { jobId: req.params.jobId };

        // V3.0 Requirement: "Every PM should have his own notes"
        // If user is NOT Admin, only show their own meetings
        if (req.user.role !== 'Admin') {
            query.pmId = req.user.id;
        }

        const meetings = await Meeting.find(query)
            .select('-versions') // Exclude heavy history by default
            .sort({ timestamp: -1 });
        res.json(meetings);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

// POST /:jobId/meetings - Sync a meeting analysis (V3.0)
router.post('/:jobId/meetings', auth, async (req, res) => {
    try {
        const { jobId } = req.params;
        const { 
            summary, 
            transcript, 
            actionItems, 
            timestamp, 
            originalRecordingId,
            meetingType,
            participants,
            consentRecord,
            confidenceMetrics
        } = req.body;

        const meeting = new Meeting({
            jobId,
            pmId: req.user.id, // Strictly linked to authenticated User
            summary,
            transcript,
            actionItems: actionItems || { pm: [], otherParties: [] },
            timestamp: timestamp || new Date(),
            originalRecordingId,
            meetingType: meetingType || 'General',
            participants: participants || [],
            consentRecord: consentRecord || { method: 'Verbal', timestamp: new Date() },
            confidenceMetrics: confidenceMetrics || { transcriptionScore: 0, diarizationScore: 0 },
            approval: { status: 'Pending' }
        });

        await meeting.save();

        // Audit Log
        await logAudit('MEETING_CREATED', meeting._id.toString(), req.user.id, {
            jobId,
            originalRecordingId,
            meetingType: meeting.meetingType,
            participantsCount: meeting.participants.length
        });

        res.status(201).json({ message: 'Meeting synced to Job Memory', meetingId: meeting._id });
    } catch (error) {
        console.error('Error syncing meeting:', error);
        res.status(500).json({ message: 'Failed to sync meeting' });
    }
});

// PUT /:jobId/meetings/:meetingId - Edit meeting notes (PM Review)
router.put('/:jobId/meetings/:meetingId', auth, async (req, res) => {
    try {
        const { summary, actionItems } = req.body;
        const meeting = await Meeting.findById(req.params.meetingId);

        if (!meeting) return res.status(404).json({ message: 'Meeting not found' });

        // Check ownership or admin role (simplified check)
        if (meeting.pmId && meeting.pmId.toString() !== req.user.id) {
             return res.status(403).json({ message: 'Not authorized to edit this meeting' });
        }

        if (meeting.approval.status === 'Approved' || meeting.approval.status === 'Discarded') {
            return res.status(400).json({ message: 'Cannot edit an approved or discarded meeting' });
        }

        // Save version history
        meeting.versions.push({
            versionNumber: meeting.versions.length + 1,
            summary: meeting.summary,
            actionItems: meeting.actionItems,
            editedBy: req.user.id,
            timestamp: new Date()
        });

        // Update fields
        meeting.summary = summary;
        meeting.actionItems = actionItems;

        await meeting.save();

        await logAudit('NOTE_EDITED', meeting._id.toString(), req.user.id, {
            version: meeting.versions.length
        });

        res.json(meeting);

    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

// POST /:jobId/meetings/:meetingId/approve - Approve Meeting Notes
router.post('/:jobId/meetings/:meetingId/approve', auth, async (req, res) => {
    try {
        const meeting = await Meeting.findById(req.params.meetingId);
        if (!meeting) return res.status(404).json({ message: 'Meeting not found' });

         if (meeting.pmId && meeting.pmId.toString() !== req.user.id) {
             return res.status(403).json({ message: 'Not authorized to approve this meeting' });
        }

        meeting.approval = {
            status: 'Approved',
            approvedBy: req.user.id,
            timestamp: new Date()
        };

        await meeting.save();

        await logAudit('NOTE_APPROVED', meeting._id.toString(), req.user.id, {
            status: 'Approved'
        });

        // Trigger Email Dispatch (Mock for now)
        // console.log('Dispatching emails for meeting:', meeting._id);

        res.json({ message: 'Meeting approved and finalized' });

    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

// POST /:jobId/ask - Ask a question to the Job Assistant
router.post('/:jobId/ask', auth, async (req, res) => {
    try {
        const { jobId } = req.params;
        const { question } = req.body;

        if (!question) {
            return res.status(400).json({ message: 'Question is required' });
        }

        // 1. Fetch Job Memory (All meetings for this job)
        // Only fetching approved ones or all? Usually all available context is better, or maybe specifically approved ones for "official" answers.
        // For strictness, let's use all but flag them if pending? For now, fetch all.
        const meetings = await Meeting.find({ jobId }).sort({ timestamp: 1 });
        
        if (meetings.length === 0) {
            return res.json({ answer: "I don't have any memory of meetings for this job yet." });
        }

        // 2. Construct Context
        const context = meetings.map(m => `
---
Meeting Date: ${new Date(m.timestamp).toLocaleDateString()}
Status: ${m.approval.status}
Meeting Type: ${m.meetingType}
Summary: ${m.summary}
Action Items: ${JSON.stringify(m.actionItems)}
---
        `).join('\n');

        // 3. Call n8n Webhook
        const N8N_WEBHOOK_URL = 'https://n8n.srv1234562.hstgr.cloud/webhook/d3fa4ff8-0214-475e-8825-8006ca6240bf';
        
        const response = await fetch(N8N_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                question,
                context
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`n8n Error (${response.status}):`, errorText);
            throw new Error(`n8n responded with ${response.status}`);
        }

        const rawText = await response.text();
        console.log('n8n Raw Response:', rawText);
        let data;
        let answerText = "I couldn't get a clear answer.";

        try {
            data = JSON.parse(rawText);
            
            // Extract answer based on observed n8n/Gemini structure
            if (data.content && data.content.parts && data.content.parts[0] && data.content.parts[0].text) {
                answerText = data.content.parts[0].text;
            } else if (data.output) {
                answerText = data.output;
            } else if (data.text) {
                answerText = data.text;
            } else if (data.answer) {
                answerText = data.answer;
            } else {
                // Fallback: try to stringify the whole thing if it's an object, or just use raw text
                answerText = typeof data === 'object' ? JSON.stringify(data) : rawText;
            }

        } catch (e) {
            console.error('Failed to parse n8n response as JSON:', e);
            answerText = rawText;
        }
        
        res.json({ answer: answerText });

    } catch (error) {
        console.error('Error asking job:', error);
        res.status(500).json({ 
            message: 'Failed to get answer from Assistant',
            details: error.message 
        });
    }
});

module.exports = router;
