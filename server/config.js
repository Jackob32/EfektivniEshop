/**
 * Created by Jakub on 25.04.2017.
 * Updated: 2025 - Modernized for Node 22 and current dependencies
 */
const express = require('express');
const mongoose = require('mongoose');
const bodyParser = require('body-parser');
const cors = require('cors');
const router = express.Router();

exports.configure = function (app) {
    app.set('port', (process.env.PORT || 3001));
    app.use(bodyParser.urlencoded({ extended: true }));
    app.use(bodyParser.json());

    if (process.env.NODE_ENV === 'production') {
        app.use(express.static('client/build'));
    } else {
        app.use(express.static(`${process.cwd()}/public`));
    }

    // Configure CORS properly instead of wildcard
    const corsOptions = {
        origin: (process.env.ALLOWED_ORIGINS || 'http://localhost:3000').split(','),
        credentials: true,
        methods: ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'DELETE'],
        allowedHeaders: [
            'Content-Type',
            'Authorization',
            'X-Requested-With',
            'Access-Control-Request-Method',
            'Access-Control-Request-Headers'
        ],
        optionsSuccessStatus: 200,
    };
    app.use(cors(corsOptions));

    // Cache control header
    app.use((req, res, next) => {
        res.setHeader('Cache-Control', 'no-cache');
        next();
    });

    app.use('/api', router);

    // Get MongoDB URI from environment or use default
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost/efectiveeshop';
    app.set('db uri', mongoUri);
};

exports.connect = function (app) {
    const mongoUri = app.get('db uri');
    mongoose.connect(mongoUri, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
        serverSelectionTimeoutMS: 5000,
    })
        .then(() => {
            console.log(`✓ Connected to MongoDB: ${mongoUri.split('@')[1] || mongoUri}`);
        })
        .catch((err) => {
            console.error('✗ MongoDB connection failed:', err.message);
            console.error('Make sure MongoDB is running. For local dev: mongod');
            process.exit(1);
        });
};