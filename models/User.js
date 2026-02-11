const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    fullName: {
        type: String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true
    },
    password: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: ['PM', 'Admin', 'Standard', 'Subcontractor', 'Homeowner'],
        default: 'Standard'
    },
    jobIds: [{
        type: String, // Or ObjectId if we had a Job model, but we use string Job IDs from the frontend
        trim: true
    }],
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('User', userSchema);
