using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EsitEgitim.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQuestionSubjectHint : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SubjectHint",
                table: "QuestionRequests",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SubjectHint",
                table: "QuestionRequests");
        }
    }
}
