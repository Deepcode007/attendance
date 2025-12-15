const { mongoose, zod} = require("./import")

const userschema = new mongoose.Schema({
    name: String,
    email: { type: String, unique: true},
    password: String,
    role: {type: String, enum:["teacher", "student"]}
})

const classschema = new mongoose.Schema({
    className: String,
    teacherId: {type: mongoose.Types.ObjectId, ref: "Users"},
    studentIds: [{type: mongoose.Types.ObjectId, ref: "Users"}]
})

const attendanceschema = new mongoose.Schema({
    classId: {type: mongoose.Types.ObjectId, ref: "Class"},
    studentId: {type: mongoose.Types.ObjectId, ref: "Users"},
    status: {type: String, enum:["present", "absent"]}
})

const usermodel = mongoose.model("Users", userschema)
const classmodel = mongoose.model("Class", classschema)
const attendancemodel = mongoose.model("Attendance", attendanceschema)


const signupzod = zod.object({
    name: zod.string(),
    email: zod.email(),
    password: zod.string().min(6),
    role: zod.enum(['student', "teacher"])
})

const loginzod = zod.object({
    email: zod.email(),
    password: zod.string().min(6)
})

module.exports = { usermodel, classmodel, attendancemodel, signupzod, loginzod }
