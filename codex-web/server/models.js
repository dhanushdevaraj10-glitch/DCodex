import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 80,
        },
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            maxlength: 160,
        },
        passwordHash: {
            type: String,
            default: '',
        },
        authProvider: {
            type: String,
            enum: ['local', 'google', 'github'],
            default: 'local',
        },
        providerId: {
            type: String,
            default: '',
        },
        avatarUrl: {
            type: String,
            default: '',
        },
        role: {
            type: String,
            enum: ['user', 'admin'],
            default: 'user',
        },
        loginCount: {
            type: Number,
            default: 0,
        },
        visitCount: {
            type: Number,
            default: 0,
        },
        lastLoginAt: {
            type: Date,
            default: null,
        },
        lastSeenAt: {
            type: Date,
            default: null,
        },
        lastPage: {
            type: String,
            default: 'index.html',
        },
    },
    {
        timestamps: true,
    }
);

const activitySchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },
        userName: {
            type: String,
            required: true,
        },
        userEmail: {
            type: String,
            required: true,
        },
        type: {
            type: String,
            enum: ['signup', 'login', 'logout', 'page_view'],
            required: true,
            index: true,
        },
        page: {
            type: String,
            default: '',
            maxlength: 120,
        },
        userAgent: {
            type: String,
            default: '',
            maxlength: 260,
        },
    },
    {
        timestamps: { createdAt: true, updatedAt: false },
    }
);

activitySchema.index({ createdAt: -1 });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export const Activity = mongoose.models.Activity || mongoose.model('Activity', activitySchema);
