import Student from '../models/Student.js'
import sendWebhook from '../services/webhookService.js'

// Register Student
export const registerStudent = async (req, res) => {
  try {

    const { name, email, course } = req.body

    // Validation
    if (!name || !email || !course) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required'
      })
    }

    // Check existing student
    const existingStudent = await Student.findOne({ email })

    if (existingStudent) {
      return res.status(409).json({
        success: false,
        message: 'Student already exists'
      })
    }

    // Save student
    const student = await Student.create({
      name,
      email,
      course
    })

    // Trigger webhook
    const webhookResponse = await sendWebhook(
      'student.registered',
      {
        studentId: student._id,
        name: student.name,
        email: student.email,
        course: student.course
      }
    )

    return res.status(201).json({
      success: true,
      message: 'Student registered successfully',
      student,
      webhookTriggered: Boolean(webhookResponse)
    })

  } catch (error) {

    console.error(error)

    return res.status(500).json({
      success: false,
      message: error.message
    })

  }
}