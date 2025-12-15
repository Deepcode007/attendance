const express = require("express")
const mongoose = require("mongoose")
const path = require("path")
const zod = require("zod")
const jwt = require("jsonwebtoken")
const bcrypt = require("bcrypt")
const {WebSocketServer} = require("ws")
require("dotenv").config({path:path.join(__dirname+"/../.env")})
const app = express()
app.use(express.json())

const {dburl, JWT_KEY} = process.env
console.log(dburl)
mongoose.connect(dburl)


module.exports = { mongoose, zod, jwt, bcrypt, WebSocketServer, app, JWT_KEY }