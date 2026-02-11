const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const User = require('../models/User');
const Otp = require('../models/Otp');

// Transporter for Nodemailer
const transporter = nodemailer.createTransport({
    service: 'gmail', // or your preferred service
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

// Register
router.post('/register', async (req, res) => {
    try {
        const { fullName, email, password } = req.body;

        // Check if user exists
        let user = await User.findOne({ email });
        if (user) {
            return res.status(400).json({ message: 'User already exists' });
        }

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Create user
        user = new User({
            fullName,
            email,
            password: hashedPassword
        });

        await user.save();

        res.status(201).json({ message: 'User registered successfully' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

// Login
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        // Check user
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        // Check password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Invalid credentials' });
        }

        // Generate Token
        const payload = {
            user: {
                id: user.id
            }
        };

        jwt.sign(
            payload,
            process.env.JWT_SECRET,
            { expiresIn: '7d' }, // Token valid for 7 days
            (err, token) => {
                if (err) throw err;
                res.json({ token, user: { id: user.id, fullName: user.fullName, email: user.email } });
            }
        );

    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

// Forgot Password
router.post('/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;
        const user = await User.findOne({ email });
        
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        // Generate OTP
        const otpHeader = Math.floor(100000 + Math.random() * 900000).toString();
        
        // Save OTP to DB
        // Remove existing OTPs for this email first
        await Otp.deleteMany({ email });
        
        const newOtp = new Otp({
            email,
            otp: otpHeader
        });
        await newOtp.save();

        // Send Email
        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: email,
            subject: 'Password Reset OTP - Voice Transcription App',
            text: `Your OTP for password reset is: ${otpHeader}. It is valid for 5 minutes.`
        };

        if (process.env.EMAIL_USER && process.env.EMAIL_USER.includes('@')) {
             await transporter.sendMail(mailOptions);
             console.log(`OTP sent to ${email}`);
        } else {
            console.log(`[MOCK] Email would be sent to ${email} with OTP: ${otpHeader}`);
            // For dev without creds, we might want to return it or just log it
        }

        res.json({ message: 'OTP sent to email (check console if in dev mode)' });

    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error sending email' });
    }
});

// Verify OTP
router.post('/verify-otp', async (req, res) => {
    try {
        const { email, otp } = req.body;
        
        const validOtp = await Otp.findOne({ email, otp });
        
        if (!validOtp) {
            return res.status(400).json({ message: 'Invalid or expired OTP' });
        }

        res.json({ message: 'OTP verified successfully' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

// Reset Password
router.post('/reset-password', async (req, res) => {
    try {
        const { email, newPassword, otp } = req.body;

        // Verify OTP again just to be safe, or trust the client flow? 
        // Better to verify one last time or rely on a temp token. 
        // For simplicity here, we re-verify or assume the client called verify-otp first.
        // Let's enforce OTP presence to complete the reset.
        const validOtp = await Otp.findOne({ email, otp });
        if (!validOtp) {
             return res.status(400).json({ message: 'Invalid or expired OTP' });
        }

        const user = await User.findOne({ email });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        // Hash new password
        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        
        await user.save();
        
        // Delete used OTP
        await Otp.deleteMany({ email });

        res.json({ message: 'Password updated successfully' });

    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

// Get Current User Profile & Stats
router.get('/me', require('../middleware/auth'), async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        if (!user) return res.status(404).json({ message: 'User not found' });

        // Fetch stats
        // We need Meeting model to count notes
        const Meeting = require('../models/Meeting');
        const notesCount = await Meeting.countDocuments({ pmId: req.user.id });
        const jobsCount = await Meeting.distinct('jobId', { pmId: req.user.id }).then(ids => ids.length);

        res.json({
            user: {
                id: user.id,
                fullName: user.fullName,
                email: user.email,
                role: user.role,
                createdAt: user.createdAt
            },
            stats: {
                notesCount,
                jobsCount,
                rating: 5.0 // Mock for now
            }
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;
